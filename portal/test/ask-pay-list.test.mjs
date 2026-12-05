import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {MockLanguageModelV4} from 'ai/test'
import {build} from 'esbuild'
import {importBundle} from './fixtures/import-bundle.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ask-pay-list.json', import.meta.url)))
const built = await build({stdin:{contents:"export {proseFallback,writingFacts} from './src/research-writing'; export {recordAnswerLines} from './src/research-record-answer'; export {groundAnswerPayload} from './src/research-grounding'; export {createAnswerWriter} from './src/research-writer'; export * from './src/ask-remuneration'; export * from './src/research-pay-facts'; export {writingPrompt} from './src/research-writing';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api = await importBundle(built.outputFiles[0].text, 'ask-pay-list')
const source = (row, i) => {
  const {url = 'https://opax.test/report', ...remuneration} = row
  const text = `${row.name} (${row.position}), ${row.body}, ${row.year} annual report: total remuneration $${row.total?.toLocaleString('en-AU')}. Reported for the period the person held the role.`
  return {resource:`pay-${i}`,slug:'',title:`${row.body} ${row.year}`,url,href:url,snippet:text,cited:true,kind:'record',remuneration}
}
const inputFor = (question = fixture.question, rows = fixture.rows) => ({question,period:{kind:'all',label:''},facts:api.writingFacts({answer:'',citations:{},sources:rows.map(source)})})
const renderFallback = input => api.groundAnswerPayload(api.proseFallback(input), input.question)
export const before = [...fixture.rows].sort((a,b) => b.total-a.total).map(r => `${api.remunerationName(r.name)} (${r.position}), ${r.body}, had reported total remuneration of $${r.total.toLocaleString('en-AU')} for ${r.year}.`).join('\n\n')
const payDraft = input => {
  const id = (name,year) => input.facts.find(f=>f.source.remuneration?.name===name&&f.source.remuneration.year===year).id
  return {answer_decision:'answer',sentences:[
    {text:'OPAX does not record public servants’ First Nations identity; I searched remuneration reported by Indigenous Business Australia, Indigenous Land and Sea Corporation and the National Indigenous Australians Agency.',facts:[]},
    {text:'Among the latest reports found, Chief Executive Officer Matthew Cameron-Smith of Indigenous Land and Sea Corporation had the largest total, $1,048,448 in 2025-26; Julie-Ann Guivarra, Chief Executive Officer / Deputy CEO of National Indigenous Australians Agency, received $779,542 that year.',facts:[id('Matthew Cameron-Smith','2025-26'),id('Julie-Ann Guivarra','2025-26')]},
    {text:'At Indigenous Business Australia, Chief Executive Officer Kirsty Moore’s latest available total was $381,941 for 2024-25.',facts:[id('Kirsty Moore','2024-25')]},
    {text:'Kirsty Moore’s 2020-21 figure is flagged for source review and is left out of this comparison.',facts:[id('Kirsty Moore','2020-21')]},
  ]}
}
const modelAnswer = async (input, draft=payDraft(input)) => {
  let prompt
  const model = new MockLanguageModelV4({doGenerate:options=>{
    prompt=JSON.parse(options.prompt.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(p=>p.type==='text').map(p=>p.text)).find(text=>text.startsWith('{"scope"')||text.startsWith('{"question"')))
    return {content:[{type:'text',text:JSON.stringify(draft)}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10},outputTokens:{total:10}},warnings:[]}
  }})
  const writer = api.createAnswerWriter({model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
  const out = await writer(input,{rounds:0,tokens:{input:0,output:0}},undefined,3000)
  return {out,model,prompt}
}
export const after = (await modelAnswer(inputFor())).out.answer

test('a pay question runs the writing turn and accepts the stubbed prose with exact cited figures',async()=>{
  const {out,model,prompt} = await modelAnswer(inputFor())
  assert.equal(model.doGenerateCalls.length,1,'the model writes even when exact record lines exist')
  const sentences=payDraft(inputFor()).sentences.map(s=>s.text)
  assert.equal(out.answer,[sentences[1],sentences[2],sentences[0],sentences[3]].join(' '),'the checked headline is promoted ahead of scope context in connected prose')
  assert.equal(out.answer,after)
  assert.equal(out.machine_written,true)
  assert.deepEqual(prompt.scope,{unrecorded_public_servant_attributes:['First Nations identity'],searched_bodies:['Indigenous Business Australia','Indigenous Land and Sea Corporation','National Indigenous Australians Agency'],body_remit:'First Nations affairs'})
  const bad = prompt.facts.find(f=>f.remuneration?.total===68310806)
  assert.equal(bad.remuneration.ranking_excluded,true)
  assert.match(bad.text,/Pay record warning/)
  assert.doesNotMatch(out.answer,/68,310,806|Claire Woodley|had reported total remuneration|^\d+\. /m)
  assert.deepEqual(out.answer.match(/\$[\d,]+/g),['$1,048,448','$779,542','$381,941'])
  for(const [id,ranges] of Object.entries(out.citations)){
    assert.ok(out.sources.some(s=>id.startsWith(s.resource+'/')))
    for(const [start,end] of ranges)assert.ok(start>=0&&end>start&&end<=Array.from(out.answer).length)
  }
  assert.equal(out.sources.find(s=>s.remuneration?.total===68310806).remuneration.ranking_excluded,true)
})

test('the writing evidence retains distinct roles, requested years and warnings',()=>{
  const prepared = api.remunerationWritingInput(inputFor())
  const plausible = prepared.facts.filter(f=>f.source.remuneration&&!f.source.remuneration.ranking_excluded)
  assert.equal(plausible.length,3,'a broad remit comparison keeps each person’s latest year')
  assert.equal(new Set(plausible.map(f=>f.source.remuneration.name)).size,3)
  assert.equal(new Set(plausible.map(f=>{const r=f.source.remuneration;return [r.name,r.body,r.position].join('|')})).size,3)
  const year = api.remunerationWritingInput(inputFor(fixture.question+' in 2024-25'))
  assert.ok(year.facts.filter(f=>!f.source.remuneration?.ranking_excluded).every(f=>f.source.remuneration.year==='2024-25'))
  assert.ok(year.facts.some(f=>f.source.remuneration.ranking_excluded),'warnings still reach the writing turn')
  assert.ok(!prepared.facts.some(f=>f.source.remuneration?.name==='Claire Woodley'))
  const series=api.remunerationWritingInput(inputFor('How did Matthew Cameron-Smith’s pay change over time?'))
  assert.equal(series.facts.filter(f=>f.source.remuneration?.name==='Matthew Cameron-Smith').length,3,'a requested series retains every reported year')
})

test('published arithmetic checks, other years and executive peers flag implausible totals conservatively', () => {
  const row = {...fixture.rows[0],total:5000000}
  assert.equal(api.implausibleRemuneration(row,[row,{...row,record_id:'older',year:'2019-20',total:300000}]),true)
  const peers = ['A','B'].map(name=>({...row,record_id:name,name,total:400000}))
  assert.equal(api.implausibleRemuneration(row,[row,...peers]),true)
  assert.equal(api.implausibleRemuneration({...row,total:1100000},[...peers]),false,'ordinary high remuneration remains eligible')
  assert.equal(api.implausibleRemuneration(row,peers.map(p=>({...p,position:'Board'}))),false,'board fees cannot set an executive pay baseline')
  for(const check of ['The published components do not add up to the published total.','components_do_not_sum_to_total']) {
    const checked = {...fixture.rows[1],checks:[check]}
    assert.equal(api.implausibleRemuneration(checked,[]),true)
    const marked = api.remunerationWritingInput(inputFor('Who are the top paid executives?',[checked]))
    assert.equal(marked.facts[0].source.remuneration.ranking_excluded,true)
  }
})

test('executive evidence excludes governance roles and gives the model the unrecorded gender scope',()=>{
  const committee = {...fixture.rows.at(-1),name:'Example Member',record_id:'committee',position:'Audit Committee member',total:900000}
  const prompt=JSON.parse(api.writingPrompt(inputFor('Who are the top paid women executives?',[...fixture.rows,committee])))
  assert.deepEqual(prompt.scope.unrecorded_public_servant_attributes,['gender'])
  assert.ok(prompt.facts.every(f=>!['Example Member','Claire Woodley'].includes(f.remuneration?.name)))
  assert.match(prompt.contract,/one factual sentence stating that OPAX does not record that attribute and naming those bodies/)
})

test('record prose remains available when the writer fails',async()=>{
  const model = new MockLanguageModelV4({doGenerate:()=>{throw Error('provider unavailable')}})
  const writer=api.createAnswerWriter({model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
  const out=await writer(inputFor(),{rounds:0,tokens:{input:0,output:0}},undefined,3000)
  assert.equal(model.doGenerateCalls.length,1)
  assert.equal(out.coherence.fallback,true)
  assert.match(out.answer,/1,048,448/)
  assert.doesNotMatch(out.answer,/68,310,806/)
})

const app = ts.createSourceFile('app.js',readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true)
const appFunction = name => app.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).getText(app)
const clientPassages = runInNewContext(appFunction('followupPassages')+';followupPassages')
const worker = ts.createSourceFile('index.ts',readFileSync(new URL('../src/index.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true)
const followupNames = new Set(['apiFollowups','passageContext','clipText','parseFollowUpLines','selectFollowUps','flattenText','evidenceIsGrounded','isEchoOfQuestion','topicWords','stemWord'])
const followupCode = worker.statements.filter(n=>ts.isFunctionDeclaration(n)&&followupNames.has(n.name?.text)).map(n=>n.getText(worker)).join('\n')

test('/api/followups omits flagged pay sources from its prompt and grounds chips only in eligible evidence', async () => {
  const {out} = await modelAnswer(inputFor())
  const passages = JSON.parse(JSON.stringify(clientPassages(out.sources)))
  assert.equal(passages.find(p=>p.remuneration?.total===68310806).remuneration.ranking_excluded,true,'the client preserves the writer’s flag')
  let prompt
  const followups = runInNewContext(ts.transpile(followupCode)+';apiFollowups',{
    remunerationFollowupPassages:api.remunerationFollowupPassages,
    saEvidenceRecord:p=>p,saEvidenceText:(_p,text)=>text,isSaHansard:()=>false,
    Response,URL,ASK_EVIDENCE_RULES:'Use supplied evidence.',FOLLOWUP_MIN_CONTEXT:200,FOLLOWUP_WANT:3,FOLLOWUP_ANSWER_BUDGET:2500,FOLLOWUP_PASSAGE_BUDGET:6000,
    SCAFFOLDING:new Set(),ABOUT_THE_OBJECT:/^never-match$/,
    json:Response.json,cacheRequest:()=>new Request('https://cache.test/followup'),sha256Hex:async()=>'',cacheBypass:()=>true,rateLimited:async()=>null,withCacheStatus:r=>r,cacheStore:()=>{},FOLLOWUPS_CACHE_TTL:86400,
    kbFetch:async(_env,_path,init)=>{prompt=init.body.query;return Response.json({answer:[
      `Q: What made Kirsty Moore's 2020-21 remuneration $68,310,806? || EV: ${out.sources.find(s=>s.remuneration?.total===68310806).snippet.split('. ')[0]}.`,
      `Q: Which role did Matthew Cameron-Smith hold? || EV: ${out.sources.find(s=>s.remuneration?.name==='Matthew Cameron-Smith').snippet}`,
    ].join('\n')})},
  })
  const response = await followups(new Request('https://opax.test/api/followups',{method:'POST',body:JSON.stringify({question:fixture.question,answer:out.answer,passages})}),{}, {})
  const body = await response.json()
  assert.doesNotMatch(prompt,/68,310,806/)
  assert.ok(body.questions.length,'eligible evidence can still produce a chip')
  assert.ok(body.questions.every(q=>!q.question.includes('68,310,806')))
  const raw = fixture.rows.map((r,i)=>({...source(r,i),text:source(r,i).snippet}))
  assert.equal(api.remunerationFollowupPassages(raw).some(p=>p.remuneration.total===68310806),false,'relative outliers are filtered even before writer annotation')
  assert.deepEqual(api.remunerationFollowupPassages([{text:'The published components do not add up to the published total.'}]),[],'legacy checked source text is also excluded')
})

for(const {question,text,draft,extra={}} of [
  {question:'Who made the most speeches?',text:'Jane Example: 42 chamber speeches from 2024-01-01 to 2024-12-31.',draft:'Jane Example led the speech count with 42 chamber speeches during 2024.',extra:{kind:'count',entities:['person:Jane Example']}},
  {question:'What was the division result?',text:'Division defeated, 12 ayes to 14 noes: Example motion (Senate, 2024-05-01).',draft:'The Senate defeated the Example motion on 1 May 2024, with 12 ayes and 14 noes.',extra:{url:'https://opax.test/doc/division-example'}},
  {question:'How much did Example Donor give?',text:'Example Donor: $500 in federal disclosed donations to Labor across 1 donation in financial years 2024-25 (published selection).',draft:'Example Donor gave Labor $500 in disclosed donations in financial year 2024-25.',extra:{receipt:{source:'Example Donor',party:'Labor',amount:500,period:'2024-25',measure:'donations'}}},
  {question:'What interests did Jane Example declare?',text:"Jane Example declared shareholdings: Example Company (federal register of interests).",draft:'Jane Example declared a shareholding in Example Company.'},
])test('the model writes exact-record evidence: '+question,async()=>{
  const input={question,period:{kind:'all',label:''},facts:api.writingFacts({answer:'',citations:{},sources:[{resource:'fact-1',slug:'',title:'Example record',url:'https://opax.test/record',href:'https://opax.test/record',snippet:text,cited:true,kind:'record',...extra}]})}
  const {out,model}=await modelAnswer(input,{answer_decision:'answer',sentences:[{text:draft,facts:[1]}]})
  assert.equal(model.doGenerateCalls.length,1)
  assert.equal(out.answer,draft)
  assert.equal(out.machine_written,true)
  assert.ok(Object.keys(out.citations).length)
})

test('a complete money comparison is written by the model rather than a calculated selection shortcut',async()=>{
  const rows=[['Labor',500],['Liberal Party',300]]
  const input={question:'Compare Labor and Liberal Party receipts in 2024-25',period:{kind:'all',label:''},facts:rows.map(([party,amount],i)=>{
    const text=`${party} received $${amount} in federal disclosed receipts across 1 receipt in financial years 2024-25 (published selection).`
    return {id:i+1,text,source:{resource:`total-${i}`,slug:'',title:party,href:'https://opax.test/record',url:'https://opax.test/record',snippet:text,cited:true,kind:'record',receipt:{source:party,party,amount,period:'2024-25',aggregate:true}}}
  })}
  const draft={answer_decision:'answer',sentences:rows.map(([party,amount],i)=>({text:`${party} received $${amount} in federal disclosed receipts in financial year 2024-25.`,facts:[i+1]}))}
  const {out,model}=await modelAnswer(input,draft)
  assert.equal(model.doGenerateCalls.length,1)
  assert.equal(out.answer,draft.sentences.map(s=>s.text).join('\n\n'))
  assert.equal(out.machine_written,true)
})

test('an unsupported figure in the writer draft uses recovery with original facts',async()=>{
  const input=inputFor(),draft=payDraft(input)
  draft.sentences[1].text=draft.sentences[1].text.replace('$1,048,448','$9,999,999')
  const {out,model}=await modelAnswer(input,draft)
  assert.equal(model.doGenerateCalls.length,2,'the writer gets one targeted revision before recovery')
  assert.ok(out.coherence.reasons.includes('figure_unbound'))
  assert.equal(out.coherence.fallback,true)
  assert.doesNotMatch(out.answer,/9,999,999/)
  assert.match(out.answer,/1,048,448/)
})
