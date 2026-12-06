// Ask answers from what research found (4 Dec 2026). A scripted model drives the real /api/ask route, with no provider
// or network calls, through the paths that used to replace or withhold the model's answer:
//  - a pay row among the results no longer swaps the model's written points for a list of pay lines;
//  - what the records could not confirm travels in its own `unconfirmed` field and closes the answer, once;
//  - a finish call that selects only coverage lines gets feedback, and the next turn answers from the records;
//  - a named-politician question on the ordinary path answers from the speeches it read rather than a gap sentence.
// Names of private people are invented; public bodies, offices and their published annual-report figures are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {StreamingResearchModel as MockLanguageModelV4} from './fixtures/research-scripted-model.mjs'
import {loadWorker,offline} from './worker-harness.mjs'
import {budgetDatabase} from './fixtures/research-budget.mjs'
import {AskStream} from './fixtures/research-app-decoders.mjs'

// The pieces checked alone at the end of the file, bundled from source before any test runs.
const built=await build({stdin:{contents:"export {foundRecordsAnswer,closeWithUnconfirmed,checkedAnswerPayload,cacheableAskAnswer} from './src/research-response';export {unconfirmedLine,replyAnswer} from './src/research-loop';export {payOnlyQuestion} from './src/research-record-answer';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',external:['node:*']})
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'))

const restore=offline(),pending=[],ctx={waitUntil:p=>pending.push(p),passThroughOnException(){}}
const plugin={name:'scripted-model',setup(b){b.onResolve({filter:/^@openrouter\/ai-sdk-provider$/},()=>({path:'scripted',namespace:'ask-answer-first'}));b.onLoad({filter:/.*/,namespace:'ask-answer-first'},()=>({contents:'export const createOpenRouter=()=>()=>globalThis.__researchModel;',loader:'js'}))}}
const h=await loadWorker(new URL('../src/index.ts',import.meta.url).pathname,new URL('../public',import.meta.url).pathname,ctx,{plugins:[plugin]})
const daily=budgetDatabase()
Object.assign(h.env,{OPENROUTER_API_KEY:'test-only-placeholder',AGENTIC_ASK_MODE:'route',RESEARCH_LOOP:'route',AGENTIC_INPUT_USD_PER_MILLION:'0.66',AGENTIC_OUTPUT_USD_PER_MILLION:'1.98',SA_HANSARD_FULL_TEXT:'true',
  COMMUNITY_DB:daily.db,ASK_LIMITER:{limit:async()=>({success:true})},MODEL_LIMITER:{limit:async()=>({success:true})}})
globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}}

// One Senate passage about redundancies at the national broadcaster, attributed to an invented senator.
const rid='2'.repeat(32),passage='The broadcaster has asked staff to volunteer for redundancies as it prepares to cut more than 200 positions after its budget was reduced.'
const pid=`${rid}/t/body/0-${passage.length}`,origin={created:'2020-06-11T00:00:00Z',collaborators:['Jordan Sample']}
const roster={people:[{name:'Jordan Sample',speeches:412,party:'Greens',states:['federal'],chambers:['senate'],first:2016,last:2026,current:true,party_now:'Greens',prints:['Sample']}]}
// Three invented federal bills, two introduced in 2024.
const bills=[['au-r9001','Aged Care Example Bill 2024','2024-09-12'],['au-r9002','Aged Care (Sample Measures) Bill 2024','2024-03-21'],['au-r9003','Housing Example Bill 2023','2023-05-10']]
  .map(([key,title,introduced])=>({key,title,short_title:title,introduced,status:'passed',status_raw:'Act',jurisdiction:'federal',originating_house:'representatives',portfolio:'Health and Aged Care'}))
// Only the assets a question needs; annual-report figures come from the tracked public data.
const realAssets=h.env.ASSETS
h.env.ASSETS={fetch:async req=>{
  const path=new URL(req.url).pathname
  if(path==='/parliamentarians.json')return Response.json(roster)
  if(path==='/bills/index.json')return Response.json({generated_at:'2026-12-01T00:00:00Z',bills})
  if(/^\/(?:annual-reports|agency-reports|audit)\//.test(path))return realAssets.fetch(req)
  return new Response('Missing',{status:404})
}}
globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input)),body=String(init?.body??'')
  assert.ok(url.hostname.startsWith('offline.'),`no network: ${url.href}`)
  if(url.pathname.endsWith('/find'))return Response.json(/redundanc/i.test(body)?{resources:{[rid]:{slug:'speech-920001',title:'Broadcasting budget',origin,extra:{metadata:{kind:'speech'}},fields:{body:{paragraphs:{[pid]:{text:passage}}}}}}}:{resources:{}})
  if(url.pathname.endsWith('/slug/speech-920001'))return Response.json({id:rid,title:'Broadcasting budget',origin,extra:{metadata:{date:'2020-06-11',speaker:'Jordan Sample'}},data:{texts:{body:{value:{body:passage}}}},usermetadata:{classifications:[{labelset:'kind',label:'speech'}]}})
  return Response.json({resources:{},fulltext:{total:0,facets:{}}})
}

const usage={inputTokens:{total:900,noCache:900,cacheRead:0,cacheWrite:0},outputTokens:{total:120,text:120,reasoning:0}}
const calls=(...list)=>({content:list.map(([name,args],i)=>({type:'tool-call',toolName:name,toolCallId:`call-${i}`,input:typeof args==='string'?args:JSON.stringify(args)})),finishReason:{unified:'tool-calls',raw:'tool_calls'},usage,warnings:[]})
const prose=text=>({content:[{type:'text',text}],finishReason:{unified:'stop',raw:'stop'},usage,warnings:[]})
const throws=()=>{throw new Error('provider unavailable')}
const script=turns=>{let n=0;return new MockLanguageModelV4({doGenerate:async options=>{const t=turns[n++];if(!t)throw new Error('no scripted turn left');return typeof t==='function'?t(options):t}})}
const decodeStream=raw=>{const parser=new AskStream({stage(){},delta(){},retry(){}});for(let i=0;i<raw.length;i+=23)parser.push(raw.slice(i,i+23));parser.push('',true);return parser.result()}
const ask=async(question,turns,{stream=false,input={}}={})=>{
  globalThis.__researchModel=script(turns)
  const quiet=[console.log,console.warn,console.error];console.log=console.warn=console.error=()=>{}
  try{
    const response=await h.fetch('/api/ask'+(stream?'?stream=1':''),{method:'POST',headers:{'content-type':'application/json','x-opax-nocache':'1'},body:JSON.stringify({question,...input})})
    const raw=await response.text()
    while(pending.length)await Promise.all(pending.splice(0))
    return {status:response.status,body:stream?decodeStream(raw):JSON.parse(raw),model:globalThis.__researchModel}
  }finally{[console.log,console.warn,console.error]=quiet;daily.sqlite.exec('DELETE FROM research_daily_spend')}
}
/** Every answer: non-empty, answered, and each citation range inside the answer on a listed source. */
const answered=(body,label)=>{
  assert.equal(typeof body.answer,'string',label);assert.ok(body.answer.trim(),`empty answer: ${label}`)
  assert.notEqual(body.answered,false,label)
  const length=Array.from(body.answer).length
  for(const [id,ranges] of Object.entries(body.citations??{})){
    for(const [a,b] of ranges)assert.ok(a>=0&&b>a&&b<=length,`${id} ${a}-${b} inside the answer: ${label}`)
    assert.ok(body.sources.some(s=>id.split('/')[0]===s.resource),`${id} is a listed source: ${label}`)
  }
}
test.after(()=>{restore();daily.close()})

const question='What did the ABC annual report say about redundancies?'
const pay=['annual_reports',{view:'remuneration',body:'Australian Broadcasting Corporation',limit:3}]
const search=['search',{query:'ABC redundancies staff'}]
const finding='Jordan Sample told the Senate on 11 June 2020 that the broadcaster had asked staff to volunteer for redundancies as it prepared to cut more than 200 positions.'
const gap='The text of the ABC annual report itself is not among these records, so its own wording on redundancies is not confirmed.'
const point={claim:finding,id:pid,quote:'asked staff to volunteer for redundancies'}

test('a pay row among the results does not replace the model\'s written points with a list of pay lines',async()=>{
  for(const stream of [false,true]){
    const run=await ask(question,[calls(pay,search),prose(JSON.stringify({points:[point]})),throws],{stream})
    assert.equal(run.status,200)
    answered(run.body,'points beside a pay row')
    assert.match(run.body.answer,/volunteer for redundancies/,'the written point is kept')
    assert.doesNotMatch(run.body.answer,/had reported total remuneration of/,'no pay list in its place')
    assert.ok(Object.keys(run.body.citations).some(id=>id.startsWith(rid)),'the passage is cited')
  }
})

// On main these two came back as one pay sentence (149 and 122 characters) though figures on staff and spending were held.
for(const [q,body] of [
  ['What do we know about CSIRO: its spending, staff, chief executive\'s pay and biggest suppliers?','Commonwealth Scientific and Industrial Research Organisation'],
  ['Give me a rundown of the Department of Defence','Department of Defence'],
])test(`a rundown of a body is not collapsed to pay lines: ${body}`,async()=>{
  const lookups=calls(['annual_reports',{view:'remuneration',body,limit:3}],['annual_reports',{view:'profile',body}])
  // The model selects every fact and writes no points; the writer then writes one sentence for each fact it was handed.
  let handed=[]
  const writer=options=>{
    const texts=options.prompt.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(part=>part.type==='text').map(part=>part.text))
    for(const text of texts){try{const value=JSON.parse(text);if(Array.isArray(value.facts))handed=value.facts.map(f=>({id:f.id,text:String(f.text)}))}catch{}}
    return prose(JSON.stringify({answer_decision:'answer',sentences:handed.map(f=>({text:f.text.replace(/\s+/g,' ').trim().replace(/[.;]*$/,'.'),facts:[f.id],coverage:false}))}))
  }
  const run=await ask(q,[lookups,calls(['answer',{facts:[1,2,3,4,5,6,7,8]}]),writer])
  assert.equal(run.status,200)
  answered(run.body,q)
  assert.ok(handed.some(f=>/remuneration/i.test(f.text))&&handed.some(f=>/staff|expenses/i.test(f.text)),'the writer gets the pay rows and the staff and spending figures')
  assert.match(run.body.answer,/staff|expenses/i,'figures beyond pay are in the answer: '+run.body.answer)
  assert.ok(run.body.answer.length>300,'more than a pay sentence: '+run.body.answer.length)
})

test('pay-only intent selects remuneration evidence',()=>{
  for(const q of ['How much was the ABC managing director paid?','Who is the highest paid agency head?','What does the Reserve Bank annual report say about the governor\'s pay?','How much did the CSIRO chief executive earn last year?','How much does the secretary of Defence make?','What compensation did the chief executive receive?','What was the commissioner\'s income from the role?','Was a termination payment made to the former managing director?','Tell me about the pay of the Defence secretary','What is the remuneration of the grants commissioner?'])assert.equal(api.payOnlyQuestion(q),true,q)
  for(const q of ['What did the ABC annual report say about redundancies?','Give me a rundown of the Department of Defence','What do we know about CSIRO: its spending, staff, chief executive\'s pay and biggest suppliers?','How many staff does the department have and what is the secretary paid?'])assert.equal(api.payOnlyQuestion(q),false,q)
})

// Review of #558: a pay question's figures come from the record lines, whatever the model writes beside them.
test('a pay question keeps its record figures: an invented figure in a model point never reaches the reader',async()=>{
  const invented={points:[{claim:'The ABC managing director was paid $9,999,999 in 2023-24.',id:'fact-1',quote:'Managing Director'}],facts:[1]}
  for(const turn of [prose(JSON.stringify(invented)),calls(['answer',invented])]){
    const run=await ask('How much was the ABC managing director paid?',[calls(pay),turn,throws])
    assert.equal(run.status,200)
    answered(run.body,'invented pay figure')
    assert.doesNotMatch(run.body.answer,/9,999,999/,'the invented figure is not shown: '+run.body.answer)
    assert.match(run.body.answer,/Australian Broadcasting Corporation/)
    assert.match(run.body.answer,/David Anderson \(Managing Director\), Australian Broadcasting Corporation, had reported total remuneration of \$1,226,614 for 2024-25\./,'the exact recorded sentence survives recovery')
  }
})

test('the highest paid agency head is the one the records rank first, not a name the model supplies',async()=>{
  const heads=['annual_reports',{view:'agency_heads',limit:3}]
  const invented={points:[{claim:'Jane Citizen, chief executive of the Example Authority, was the highest paid agency head with $8,765,432.',id:'fact-1',quote:'Chief Executive'}],facts:[1]}
  const run=await ask('Who is the highest paid agency head according to the annual reports?',[calls(heads),prose(JSON.stringify(invented)),throws])
  assert.equal(run.status,200)
  answered(run.body,'invented top head')
  assert.doesNotMatch(run.body.answer,/Jane Citizen|8,765,432/,'the invented head is not shown: '+run.body.answer)
  assert.match(run.body.answer,/\$[\d,]{7,}/)
})

test('with no points written, a pay question still answers from its record lines',async()=>{
  const run=await ask('How much was the ABC managing director paid?',[calls(pay),calls(['answer',{facts:[1]}]),throws])
  assert.equal(run.status,200)
  answered(run.body,'facts only')
  assert.match(run.body.answer,/Australian Broadcasting Corporation/)
  assert.match(run.body.answer,/\$[\d,]{7,}/,'the reported figure is given')
})

test('what the records could not confirm closes the answer once, after the findings',async()=>{
  for(const stream of [false,true]){
    const run=await ask(question,[calls(search),prose(JSON.stringify({points:[point],unconfirmed:gap})),throws],{stream})
    assert.equal(run.status,200)
    answered(run.body,'unconfirmed line')
    const text=run.body.answer,at=text.indexOf('is not among these records')
    assert.ok(at>text.indexOf('volunteer for redundancies')&&text.indexOf('volunteer for redundancies')>=0,'the finding leads and the gap follows: '+text)
    assert.equal(text.split('is not among these records').length,2,'said once')
    assert.match(text.trim(),/not confirmed\.$/,'it is the last line')
    assert.equal(run.body.answer_decision,'answer')
  }
})

test('an answer object that opens with unconfirmed is still read as the answer',async()=>{
  const run=await ask(question,[calls(search),prose(JSON.stringify({unconfirmed:gap,points:[point]})),throws])
  answered(run.body,'unconfirmed first')
  assert.match(run.body.answer,/volunteer for redundancies/)
  assert.ok(run.body.answer.indexOf('is not among these records')>run.body.answer.indexOf('volunteer for redundancies'))
})

test('points written as plain strings: asked once for the cited form; with no turn left they stand rather than be lost',async()=>{
  const strings=prose(JSON.stringify({unconfirmed:gap,points:[finding,'The broadcaster\'s budget had been reduced before the redundancy round.']}))
  // A turn remains: the model is told the form and its next answer, cited, is the one shown.
  const repaired=await ask(question,[calls(search),strings,prose(JSON.stringify({points:[point]})),throws])
  answered(repaired.body,'string points, repaired')
  assert.match(JSON.stringify(repaired.model.doGenerateCalls[2].prompt),/each point is an object/)
  assert.ok(Object.keys(repaired.body.citations).some(id=>id.startsWith(rid)),'the repaired answer is cited')
  // The provider fails after the string answer: the sentences are the answer.
  const kept=await ask(question,[calls(search),strings,throws,throws])
  answered(kept.body,'string points, kept')
  assert.match(kept.body.answer,/volunteer for redundancies/)
  assert.match(kept.body.answer,/budget had been reduced/)
})

test('an unconfirmed line alone is not an answer: the model is asked again, and the findings answer with the gap last',async()=>{
  const run=await ask(question,[calls(search),prose(JSON.stringify({unconfirmed:gap,points:[]})),prose(JSON.stringify({unconfirmed:gap,points:[point]})),throws])
  answered(run.body,'gap alone')
  const text=run.body.answer
  assert.ok(text.indexOf('volunteer for redundancies')>=0&&text.indexOf('is not among these records')>text.indexOf('volunteer for redundancies'),text)
  assert.equal(run.model.doGenerateCalls.length,3,'the gap alone was sent back once')
})

test('finish on coverage lines alone gets feedback; the next turn answers from the passage found',async()=>{
  const state=['annual_reports',{view:'remuneration',body:'Department of Education Western Australia',limit:3}]
  const run=await ask('What did the WA Department of Education annual report say about redundancies?',[calls(state,search),calls(['finish',{facts:[1]}]),prose(JSON.stringify({points:[point],unconfirmed:'The WA Department of Education annual report is not among these records.'})),throws])
  assert.equal(run.status,200)
  answered(run.body,'finish on coverage')
  assert.equal(run.body.answer_decision,'answer')
  assert.match(run.body.answer,/volunteer for redundancies/)
  assert.doesNotMatch(run.body.answer.split('\n')[0],/none matches|not covered by this tool/,'the coverage line does not lead')
  const feedback=JSON.stringify(run.model.doGenerateCalls[2].prompt)
  assert.match(feedback,/answer with points from the records and passages found/)
})

test('a list of introduced bills written from the bill records held is accepted, not sent back for a calculated line',async()=>{
  const q='What federal bills about aged care were introduced in 2024?'
  const listed={points:[{claim:'Two federal bills about aged care were introduced in 2024: the Aged Care Example Bill 2024 and the Aged Care (Sample Measures) Bill 2024.'}]}
  const run=await ask(q,[calls(['count_records',{record_type:'bills',since:'2024-01-01',until:'2024-12-31',include_records:true}]),prose(JSON.stringify(listed)),throws])
  assert.equal(run.status,200)
  answered(run.body,q)
  assert.match(run.body.answer,/Aged Care Example Bill 2024/)
  assert.equal(run.model.doGenerateCalls.length<=3,true,'no repair turns: '+run.model.doGenerateCalls.length)
  assert.doesNotMatch(JSON.stringify(run.body.research?.rejections??[]),/Fetch the complete introduction list/)
})

test('a bill list names only bills among the records fetched: an invented title never reaches the reader',async()=>{
  const q='What federal bills about aged care were introduced in 2024?'
  const count=(since,until)=>['count_records',{record_type:'bills',since,until,include_records:true}]
  const made={points:[{claim:'Three bills were introduced in 2024, including the Aged Care (Invented Levy) Bill 2024.'}]}
  const listed={points:[{claim:'Two federal bills about aged care were introduced in 2024: the Aged Care Example Bill 2024 and the Aged Care (Sample Measures) Bill 2024.'}]}
  // An invented title fails checking; recovery retains the fetched bill evidence.
  const one=await ask(q,[calls(count('2024-01-01','2024-12-31')),prose(JSON.stringify(made)),throws])
  answered(one.body,'invented bill title, one count')
  assert.doesNotMatch(one.body.answer,/Invented Levy/,one.body.answer)
  assert.match(one.body.answer,/Aged Care \(Sample Measures\) Bill 2024/)
  // Two count calls: one model repair and the writing turn, from fetched bills only.
  const two=await ask(q,[calls(count('2024-01-01','2024-06-30'),count('2024-07-01','2024-12-31')),prose(JSON.stringify(made)),prose(JSON.stringify(listed)),throws])
  answered(two.body,'invented bill title, two counts')
  assert.doesNotMatch(two.body.answer,/Invented Levy/,two.body.answer)
  assert.match(two.body.answer,/Aged Care Example Bill 2024/)
  assert.ok(two.model.doGenerateCalls.length<=4,'one repair and one writing turn: '+two.model.doGenerateCalls.length)
})

test('each kind of feedback is given once a question: a repeat stands instead of looping to the round limit',async()=>{
  // Bare-string points twice: the second set stands, uncited.
  const strings=prose(JSON.stringify({points:[finding]}))
  const twice=await ask(question,[calls(search),strings,strings,throws,throws,throws])
  answered(twice.body,'string points twice')
  assert.match(twice.body.answer,/volunteer for redundancies/)
  assert.ok(twice.model.doGenerateCalls.length<=4,'no loop: '+twice.model.doGenerateCalls.length+' model calls')
  // finish on coverage lines twice: the second stands.
  const state=['annual_reports',{view:'remuneration',body:'Department of Education Western Australia',limit:3}]
  const finish=calls(['finish',{facts:[1]}])
  const again=await ask('What did the WA Department of Education annual report say about redundancies?',[calls(state),finish,finish,finish,finish,finish,finish,throws])
  assert.equal(again.status,200)
  assert.ok(again.body.answer.trim())
  assert.ok(again.model.doGenerateCalls.length<=4,'no loop: '+again.model.doGenerateCalls.length+' model calls')
})

test('the answer instructions say what a good answer does with a gap, in positive terms',async()=>{
  const run=await ask(question,[calls(search),prose(JSON.stringify({points:[point]})),throws])
  const instructions=JSON.stringify(run.model.doGenerateCalls[0].prompt.filter(p=>['system','developer'].includes(p.role)))
  assert.match(instructions,/one plain sentence for the reader naming what is missing/)
  assert.match(instructions,/Every point is a finding/)
  assert.match(instructions,/answer from the records found that bear on the question/)
  assert.doesNotMatch(instructions,/never in its place/)
})

test('the unconfirmed line is one plain sentence, and an empty one is nothing',()=>{
  assert.equal(api.unconfirmedLine('  The report itself\n is not among these records '),'The report itself is not among these records.')
  assert.equal(api.unconfirmedLine('- Its figures were not confirmed.'),'Its figures were not confirmed.')
  for(const empty of ['',' ','…',undefined,null,7,{}])assert.equal(api.unconfirmedLine(empty),'')
  // It says what was not found and asserts nothing new: no quotation marks, no dollar figure, no allegation.
  assert.equal(api.unconfirmedLine('The report’s “fraud chapter” is not among these records.'),'The report’s fraud chapter is not among these records.')
  for(const assertion of ['The minister took “$50,000 in bribes”, which the records do not show.','No record confirms the $50,000 payment.','The records do not show that the secretary acted corruptly.','The department ran the program well.'])
    assert.equal(api.unconfirmedLine(assertion),'',assertion)
  assert.equal(api.closeWithUnconfirmed({answer:'A finding.',citations:{},sources:[],unconfirmed:'The minister took “$50,000 in bribes”, not shown here.'}).answer,'A finding.','a stored line is checked again at the boundary')
  assert.ok(api.unconfirmedLine('x'.repeat(900)).length<=401)
  assert.deepEqual(api.replyAnswer('{"unconfirmed":"","points":[{"claim":"A finding."}]}'),{unconfirmed:'',points:[{claim:'A finding.'}]})
  assert.equal(api.replyAnswer('{"unconfirmed":"Only a gap."}'),null,'a gap with no points or facts is not an answer object')
})

test('the boundary appends the unconfirmed line last, once, and leaves non-answers alone',()=>{
  const base={answer:'A finding from the record.',citations:{'r1/t/body/0':[[0,26]]},sources:[{resource:'r1',cited:true}],unconfirmed:gap}
  const closed=api.closeWithUnconfirmed(base)
  assert.equal(closed.answer,'A finding from the record.\n\n'+gap)
  assert.deepEqual(closed.citations,base.citations,'citation ranges are untouched')
  assert.equal(api.closeWithUnconfirmed(closed).answer,closed.answer,'a replayed answer does not gain it twice')
  for(const payload of [{...base,answered:false},{...base,answer_decision:'refusal'},{...base,answer_decision:'clarification'},{...base,answer:''},{...base,unconfirmed:' '}])
    assert.equal(api.closeWithUnconfirmed(payload),payload)
  // A prefix shown while the answer streams never carries the line; the completed answer does.
  assert.doesNotMatch(String(api.checkedAnswerPayload(base,question,true).answer),/not among these records/)
  assert.match(String(api.checkedAnswerPayload(base,question).answer).trim(),/not confirmed\.$/)
})

test('speeches that were read answer a position question in their own words when no summary was written',()=>{
  const speech={resource:'rid9',slug:'speech-930001',title:'Housing supply',href:'/doc/speech-930001',kind:'speech',speaker:'Jordan Sample',date:'2025-02-11',snippet:'I propose a five-year pause on the tax for essential building materials for new homes.',cited:false}
  const payload={answer:'This selection does not establish their position on that topic.',citations:{},sources:[speech],scope:{speaker:'Jordan Sample'},answer_status:'evidence_gap',machine_written:false}
  const out=api.foundRecordsAnswer(payload,'What has Jordan Sample said about housing?')
  assert.ok(out);assert.equal(out.answered,true);assert.equal(out.answer_decision,'answer');assert.equal(out.answer_status,undefined)
  assert.match(out.answer,/five-year pause/);assert.doesNotMatch(out.answer,/does not establish/)
  assert.ok(Object.keys(out.citations).some(id=>id.startsWith('rid9')),'the speech is cited')
  assert.equal(out.sources[0].cited,true)
  assert.equal(api.cacheableAskAnswer(out,false),false,'a record list is not stored: the next ask may write a summary')
  assert.equal(api.foundRecordsAnswer({...payload,sources:[]},'What has Jordan Sample said about housing?'),null,'nothing read, nothing to list')
})

test('a pay question reaches the writer and its supported model draft is the answer',async()=>{
  const draft='David Anderson’s reported remuneration at the Australian Broadcasting Corporation was $1,226,614 in 2024-25.'
  let received
  const write=options=>{
    const texts=options.prompt.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(p=>p.type==='text').map(p=>p.text))
    received=texts.map(text=>{try{return JSON.parse(text)}catch{return null}}).find(value=>value?.facts&&value?.contract)
    const fact=received.facts.find(f=>f.remuneration?.name==='David Anderson'&&f.remuneration.year==='2024-25')
    assert.ok(fact,'the writer gets the original pay evidence')
    return prose(JSON.stringify({answer_decision:'answer',sentences:[{text:draft,facts:[fact.id]}]}))
  }
  const run=await ask('How much was the ABC managing director paid?',[calls(pay),calls(['answer',{facts:[1,2,3,4]}]),write])
  answered(run.body,'model-written pay')
  assert.equal(run.model.doGenerateCalls.length,3,'lookup, selection and writing turn')
  assert.equal(run.body.answer,draft)
  assert.doesNotMatch(run.body.answer,/had reported total remuneration|^\d+\. /m)
})

test('checked record points keep the model’s wording through the research loop',async()=>{
  const claim='David Anderson’s reported remuneration at the Australian Broadcasting Corporation was $1,226,614 in 2024-25.'
  const context='The figures describe remuneration for the reporting periods shown.'
  const run=await ask('How much was the ABC managing director paid?',[calls(pay),calls(['answer',{facts:[1,2,3,4],points:[{claim,id:'fact-3',quote:'Managing Director'}]}]),prose(JSON.stringify({answer_decision:'answer',sentences:[{text:context,facts:[]}]}))])
  answered(run.body,'checked model record point')
  assert.match(run.body.answer,/David Anderson’s reported remuneration/)
  assert.equal(run.body.answer.split(claim).length,2)
  assert.doesNotMatch(run.body.answer,/had reported total remuneration/)
})
