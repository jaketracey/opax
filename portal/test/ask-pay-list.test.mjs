import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {build} from 'esbuild'
import {importBundle} from './fixtures/import-bundle.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ask-pay-list.json', import.meta.url)))
const built = await build({stdin:{contents:"export {proseFallback,writingFacts} from './src/research-writing'; export {recordAnswerLines} from './src/research-record-answer'; export {groundAnswerPayload} from './src/research-grounding'; export {createAnswerWriter} from './src/research-writer'; export * from './src/ask-remuneration';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api = await importBundle(built.outputFiles[0].text, 'ask-pay-list')
const source = (row, i) => {
  const {url = 'https://opax.test/report', ...remuneration} = row
  const text = `${row.name} (${row.position}), ${row.body}, ${row.year} annual report: total remuneration $${row.total?.toLocaleString('en-AU')}. Reported for the period the person held the role.`
  return {resource:`pay-${i}`,slug:'',title:`${row.body} ${row.year}`,url,href:url,snippet:text,cited:true,kind:'record',remuneration}
}
const inputFor = (question = fixture.question, rows = fixture.rows) => ({question,period:{kind:'all',label:''},facts:api.writingFacts({answer:'',citations:{},sources:rows.map(source)})})
const listLines = text => text.split('\n').filter(line => /^\d+\. /.test(line))
const render = input => api.groundAnswerPayload(api.proseFallback(input), input.question)

// Before/after in the PR are both rendered from this compact, real-data fixture.
export const before = [...fixture.rows].sort((a,b) => b.total-a.total).map(r => `${api.remunerationName(r.name)} (${r.position}), ${r.body}, had reported total remuneration of $${r.total.toLocaleString('en-AU')} for ${r.year}.`).join('\n\n')
export const after = render(inputFor()).answer

test('First Nations executive pay is scoped, grouped by person, dated, ranked and grounded through the answer writer', async () => {
  const input = inputFor()
  const writer = api.createAnswerWriter({modelBudgetSpent:async()=>{throw Error('record lists need no model')}})
  const out = api.groundAnswerPayload(await writer(input,{rounds:0,tokens:{input:0,output:0}},undefined,3000),input.question)
  assert.equal(out.answer, after)
  assert.match(out.answer,/^OPAX does not record public servants’ First Nations identity; this list ranks executives of Indigenous Business Australia, Indigenous Land and Sea Corporation and National Indigenous Australians Agency by each person’s latest reported total remuneration, with the year shown\./)
  assert.deepEqual(listLines(out.answer),[
    '1. Matthew Cameron-Smith: $1,048,448 (Chief Executive Officer; Indigenous Land and Sea Corporation; 2025-26).',
    '2. Julie-Ann Guivarra: $779,542 (Chief Executive Officer / Deputy CEO; National Indigenous Australians Agency; 2025-26).',
    '3. Kirsty Moore: $381,941 (Chief Executive Officer; Indigenous Business Australia; 2024-25).',
  ])
  assert.doesNotMatch(out.answer,/68,310,806|Claire Woodley|had reported total remuneration/)
  assert.match(out.answer,/Left out of the ranking: Kirsty Moore’s 2020-21 figure, which looks wrong in the published source\./)
  assert.equal(out.sources.find(s=>s.remuneration?.total===68310806).remuneration.ranking_excluded,true)
  for (const [id,ranges] of Object.entries(out.citations)) {
    assert.ok(out.sources.some(s=>id.startsWith(s.resource+'/')))
    for (const [start,end] of ranges) assert.ok(start>=0 && end>start && end<=Array.from(out.answer).length)
  }
  const sourceByPerson = name => out.sources.find(s=>s.remuneration?.name===name && s.remuneration.year==='2025-26')
  for(const name of ['Matthew Cameron-Smith','Julie-Ann Guivarra']) {
    const s = sourceByPerson(name)
    assert.ok(out.citations[s.resource+'/t/body/0'].some(([start,end])=>Array.from(out.answer).slice(start,end).join('').includes(`${name}:`)))
  }
})

test('a requested year selects that year; ranking uses the latest row even when an older row pays more', () => {
  const out = render(inputFor(fixture.question+' in 2024-25'))
  assert.deepEqual(listLines(out.answer).map(s=>/: (\$[\d,]+)/.exec(s)[1]),['$820,005','$534,655','$381,941'])
  assert.ok(listLines(out.answer).every(s=>s.includes('; 2024-25)')))
  assert.doesNotMatch(out.answer,/2025-26|2020-21 figure/)
  const constrained = inputFor(fixture.question)
  constrained.constraints = {remunerationYear:'2023-24'}
  assert.equal(listLines(render(constrained).answer).length,1)
  assert.match(render(constrained).answer,/Matthew Cameron-Smith: \$939,425/)
})

test('ten distinct people are shown and additional eligible people are counted in the sources', () => {
  const extras = Array.from({length:12},(_,i)=>({...fixture.rows[1],record_id:`extra-${i}`,name:`Example Person ${i}`,total:300000-i,year:'2025-26'}))
  const out = render(inputFor(fixture.question,[...fixture.rows,...extras]))
  assert.equal(listLines(out.answer).length,10)
  assert.match(out.answer,/5 more executives are in the retrieved sources\./)
  assert.equal(new Set(listLines(out.answer).map(s=>s.split(': ')[0].replace(/^\d+\. /,''))).size,10)
  assert.match(render(inputFor(fixture.question,[...fixture.rows,...extras.slice(0,8)])).answer,/1 more executive is in the retrieved sources\./)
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
    const out = render(inputFor('Who are the top paid executives?',[checked]))
    assert.equal(listLines(out.answer).length,0)
    assert.match(out.answer,/No rows suitable for this ranking/)
  }
})

test('board and committee members are excluded for exec questions; unrecorded gender is stated', () => {
  const committee = {...fixture.rows.at(-1),name:'Example Member',record_id:'committee',position:'Audit Committee member',total:900000}
  const out = render(inputFor('Who are the top paid women executives?',[...fixture.rows,committee]))
  assert.match(out.answer,/OPAX does not record public servants’ gender/)
  assert.doesNotMatch(out.answer,/Example Member|Claire Woodley/)
  assert.ok(render(inputFor('Who are the top paid people?')).answer.includes('Claire Woodley'))
})

test('identity answers and agency-head ranking keep their existing rendering', () => {
  const identity = render(inputFor('Who is Kirsty Moore?')).answer
  assert.match(identity,/Kirsty Moore is listed as Chief Executive Officer at Indigenous Business Australia in the 2024-25 annual report/)
  assert.doesNotMatch(identity,/^1\.|This list|OPAX/)
  const input = inputFor('Who are the highest paid agency heads?')
  const answer = render(input).answer
  assert.match(answer,/^Matthew Cameron-Smith \(Chief Executive Officer\), Indigenous Land and Sea Corporation, had the highest reported total remuneration among agency heads in the published 2025-26 records: \$1,048,448\./)
  assert.doesNotMatch(answer,/This list|OPAX|Left out/)
})

const app = ts.createSourceFile('app.js',readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true)
const appFunction = name => app.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).getText(app)
const clientPassages = runInNewContext(appFunction('followupPassages')+';followupPassages')
const worker = ts.createSourceFile('index.ts',readFileSync(new URL('../src/index.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true)
const followupNames = new Set(['apiFollowups','passageContext','clipText','parseFollowUpLines','selectFollowUps','flattenText','evidenceIsGrounded','isEchoOfQuestion','topicWords','stemWord'])
const followupCode = worker.statements.filter(n=>ts.isFunctionDeclaration(n)&&followupNames.has(n.name?.text)).map(n=>n.getText(worker)).join('\n')

test('/api/followups omits flagged pay sources from its prompt and grounds chips only in eligible evidence', async () => {
  const out = render(inputFor())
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
