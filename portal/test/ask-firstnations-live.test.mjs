import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {MockLanguageModelV4} from 'ai/test'
import {importBundle} from './fixtures/import-bundle.mjs'
import {reviewBaselinePlugins} from './fixtures/review-baseline.mjs'

const built=await build({stdin:{contents:"export {runAgentic,inferPeriod} from './src/agentic-ask';export {createResearch} from './src/research-loop';export {createAnswerWriter} from './src/research-writer';export {callTool} from './src/tools';export * from './src/research-writing';export * from './src/research-record-figures';export * from './src/research-pay-facts';export * from './src/body-remits';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',plugins:reviewBaselinePlugins()})
const api=await importBundle(built.outputFiles[0].text,'firstnations-live')
const asset=async path=>{try{return JSON.parse(readFileSync(new URL('../public'+path,import.meta.url),'utf8'))}catch{return null}}
const scope={people:[],parties:[],bills:[],ambiguous:false,unresolved:false}
const env={asset,origin:'https://opax.com.au',ask:true}
const query={view:'remuneration',remit:'first_nations',latest_per_person:true,executives_only:true,highest_per_body:true,limit:8}
const reply=content=>({content,finishReason:{unified:content[0].type==='tool-call'?'tool-calls':'stop',raw:'stop'},usage:{inputTokens:{total:20},outputTokens:{total:20}},warnings:[]})
const money=n=>'$'+n.toLocaleString('en-AU')
const gap='OPAX does not record whether a person is Aboriginal or Torres Strait Islander.'
let after
async function remitRows(args=query){
  const rows=[]
  let offset=0,last
  for(let i=0;i<4&&rows.length<8;i++){
    last=await api.callTool(env,'annual_reports',{...args,offset,limit:8-rows.length})
    rows.push(...last.rows)
    if(typeof last.next_offset!=='number'||last.next_offset<=offset)break
    offset=last.next_offset
  }
  return {...last,rows}
}

test('remit retrieval ranks latest plausible people before pagination and retains subsidiary executives',async()=>{
  const out=await remitRows()
  assert.ok(out.rows.length>=5)
  assert.ok(out.rows.every(r=>api.bodyRemit(r.body)),JSON.stringify(out.rows))
  for(const body of ['Indigenous Business Australia','Aboriginal Hostels Limited','Torres Strait Regional Authority'])assert.ok(out.rows.some(r=>r.body===body),body)
  assert.ok(out.rows.some(r=>r.name==='Matthew Cameron-Smith'),'Voyages executive remains eligible when the latest report shortens his title')
  assert.equal(new Set(out.rows.map(r=>r.name+'|'+r.body)).size,out.rows.length)
  assert.ok(out.citations.some(c=>/whose remit is First Nations affairs/.test(c.text)&&/aph.gov.au/.test(c.url)))
  const all=await remitRows({...query,latest_per_person:false,highest_per_body:false})
  assert.ok(all.rows.some(r=>/Voyag/i.test(r.position)),'the published subsidiary title is eligible too')
  assert.ok(all.rows.some(r=>r.year!==out.rows.find(p=>p.name===r.name&&p.body===r.body)?.year),'older large figures would otherwise crowd the first page')
  const wrong=await api.callTool(env,'annual_reports',{...query,body:'Australia Post'})
  assert.deepEqual(wrong.rows,[])
  const page=await api.callTool(env,'annual_reports',{...query,limit:2,offset:3})
  assert.deepEqual(page.rows.map(r=>r.record_id),out.rows.slice(3,3+page.rows.length).map(r=>r.record_id))
})

test('the actual route retrieves body remits from the identity term, then publishes checked model prose',async()=>{
  const questions=['Who are the top paid First Nations execs','Who are the highest paid Indigenous executives?','Which Aboriginal public servants are paid most?']
  for(const question of questions){
    let writerCalls=0,prior
    const model=new MockLanguageModelV4({doGenerate:options=>{
      const text=options.prompt.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(c=>c.type==='text').map(c=>c.text)).find(t=>t.startsWith('{'))
      const prompt=JSON.parse(text)
      if(prompt.facts){
        writerCalls++
        assert.equal(prompt.scope.body_remit,'First Nations affairs')
        const facts=prompt.facts.filter(f=>f.remuneration&&!f.remuneration.ranking_excluded)
        assert.ok(facts.length>=5)
        assert.ok(facts.every(f=>api.bodyRemit(f.remuneration.body)))
        const sentences=[{text:gap,facts:[]},...facts.map((f,i)=>({text:(i?'': 'Among executives at Commonwealth bodies whose remit is First Nations affairs, ')+`${f.remuneration.name}, ${f.remuneration.position} at ${f.remuneration.body}, received ${money(f.remuneration.total)} in ${f.remuneration.year}.`,facts:[f.id]}))]
        return reply([{type:'text',text:JSON.stringify({answer_decision:'answer',sentences})}])
      }
      prior=prompt.prior_records
      assert.equal(prompt.constraints.remunerationRemit,'first_nations')
      assert.ok(prior?.length)
      const ids=prior.flatMap(r=>r.facts.filter(f=>f.remuneration).map(f=>f.id))
      return reply([{type:'tool-call',toolName:'answer',toolCallId:'finish',input:JSON.stringify({facts:ids})}])
    }})
    const research=api.createResearch({model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
    const run=await api.runAgentic(question,{asset,origin:env.origin,kb:async()=>({}),generate:async()=>{throw Error('unexpected planner')},research},async()=>{},40_000,api.inferPeriod(question),{},scope)
    assert.equal(writerCalls,1)
    assert.equal(run.qualitative.machine_written,true,JSON.stringify(run.qualitative))
    assert.ok(!run.qualitative.coherence?.fallback,JSON.stringify(run.qualitative.coherence))
    assert.match(run.answer,/whose remit is First Nations affairs/)
    assert.doesNotMatch(run.answer,/\n\n/,'the prose is not displayed as one list item per paragraph')
    assert.equal(run.answer.split(gap).length-1,1)
    assert.doesNotMatch(run.answer,/Paul Graham|Australia(?:n)? Post|Snowy|NBN|Future Fund|Superannuation Corporation|had reported total remuneration|^\s*(?:[-*]|\d+\.)/m)
    assert.ok(Object.keys(run.qualitative.citations).length)
    after??=run.answer
  }
})

test('negative identity caveats pass, while a caveat cannot license a positive identity claim',()=>{
  const text='Jane Example received $500 in 2024-25.'
  const source={resource:'row',slug:'',kind:'record',title:'Remuneration',url:'https://example.test',href:'https://example.test',cited:true,snippet:text,remuneration:{record_id:'row',name:'Jane Example',body:'Indigenous Business Australia',position:'Chief Executive Officer',total:500,year:'2024-25'}}
  const input={question:'Who are the top paid First Nations execs',period:{kind:'all'},facts:api.writingFacts({answer:'',citations:{},sources:[source]})}
  const check=(text,ids=[])=>api.unsupportedRecordFigures(input.question,api.verifyWrittenAnswer({sentences:[{text,facts:ids}]},input),input.facts)
  assert.equal(check(gap),false)
  assert.equal(check('These records do not record whether a person is Aboriginal or Torres Strait Islander.'),false)
  assert.equal(check('OPAX’s records do not record whether a person is Indigenous.'),false)
  assert.equal(check('The records do not identify any individual as a First Nations executive or record any individual’s First Nations status, so no ranked list of top-paid First Nations executives can be confirmed.'),false)
  assert.equal(check(gap+' But Jane Example is Aboriginal.',[1]),true)
  assert.equal(check(gap+' Jane Example is a First Nations executive.',[1]),true)
  const identity={...source,resource:'identity',remuneration:undefined,snippet:'Jane Example identifies as Aboriginal.'}
  const explicit=api.writingFacts({answer:'',citations:{},sources:[identity]})
  const identityClaim=api.verifyWrittenAnswer({sentences:[{text:identity.snippet,facts:[1]}]},{...input,facts:explicit})
  assert.equal(api.unsupportedRecordFigures(input.question,identityClaim,explicit),true,'a pay comparison never asserts personal identity, even from another record')
  assert.equal(check('Among executives at Commonwealth bodies whose remit is First Nations affairs, Jane Example received $500 in 2024-25.',[1]),false)
})

test('unavailable writer recovery is scoped prose and never a global ranking',async()=>{
  const found=await api.callTool(env,'annual_reports',query)
  const facts=found.citations.filter(c=>c.remuneration).map((c,i)=>({id:i+1,text:c.text,source:{resource:'fact-'+i,slug:'',title:'Remuneration',url:c.url,href:c.url,cited:true,kind:'record',snippet:c.text,remuneration:c.remuneration}}))
  const writer=api.createAnswerWriter({model:new MockLanguageModelV4({doGenerate:()=>{throw Error('offline')}}),modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
  const out=await writer({question:'Who are the top paid First Nations execs',period:{kind:'all'},facts},{rounds:0,tokens:{input:0,output:0}},undefined,3000)
  assert.ok(out.coherence.fallback)
  assert.match(out.answer,/whose remit is First Nations affairs/)
  assert.doesNotMatch(out.answer,/had reported total remuneration|Australia Post|^[-*\d]/m)
})

test.after(()=>{if(process.env.OPAX_LIVE_FIX_ANSWER)writeFileSync(process.env.OPAX_LIVE_FIX_ANSWER,after+'\n')})
