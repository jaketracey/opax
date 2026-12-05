import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {MockLanguageModelV4} from 'ai/test'
import {writeFileSync} from 'node:fs'
import {importBundle} from './fixtures/import-bundle.mjs'
import {drafts,makeInput,gap} from './fixtures/writer-realistic-drafts.mjs'

const built=await build({stdin:{contents:"export {createAnswerWriter} from './src/research-writer';export {recordFigureFailures} from './src/research-record-figures';export {verifyWrittenAnswer} from './src/research-writing';export {groundAnswerPayload} from './src/research-grounding';export {closeWithUnconfirmed} from './src/research-response';export {logWriterRejection} from './src/research-writer-diagnostics';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api=await importBundle(built.outputFiles[0].text,'writer-revise')
const response=draft=>({content:[{type:'text',text:typeof draft==='string'?draft:JSON.stringify(draft)}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10},outputTokens:{total:10}},warnings:[]})
const good=drafts.find(d=>d.id==='exact_last').draft
const bad=drafts.find(d=>d.id==='wrong_body').draft
const stats=()=>({rounds:0,tokens:{input:0,output:0}})
const options=model=>({model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})}})
const report=[]
async function run(turns,input=makeInput(),remaining=4000){
  let calls=0;const logged=[],original=console.log
  const model=new MockLanguageModelV4({doGenerate:()=>response(turns[Math.min(calls++,turns.length-1)])})
  console.log=line=>{if(typeof line==='string'&&line.startsWith('{'))logged.push(JSON.parse(line))}
  const usage=stats()
  try{return {out:await api.createAnswerWriter(options(model))(input,usage,undefined,remaining),model,logged,usage}}
  finally{console.log=original}
}
for(const d of drafts)test('realistic writer draft: '+d.label,async()=>{
  const {out,model,logged}=await run([d.draft])
  report.push({id:d.id,label:d.label,valid:d.valid,reasons:out.coherence?.reasons??[],fallback:out.coherence?.fallback??false,calls:model.doGenerateCalls.length})
  assert.equal(out.coherence.fallback,!d.valid,JSON.stringify({id:d.id,coherence:out.coherence,logged}))
  assert.equal(out.machine_written,d.valid)
  assert.equal(model.doGenerateCalls.length,d.valid?1:2)
  assert.deepEqual(api.recordFigureFailures(makeInput().question,out,makeInput().facts),[],'published recovery remains strictly bound')
  for(const log of logged.filter(l=>l.kind==='writer_rejected')){
    assert.deepEqual(Object.keys(log).sort(),['claims','kind','reasons','stage'])
    assert.ok(log.reasons.length)
    assert.ok(log.claims.every(c=>Array.from(c).length<=160))
    assert.ok(!JSON.stringify(log).includes(makeInput().question))
  }
})

test('a rejected draft gets exactly one revision with the rule, sentence and real fact',async()=>{
  const {out,model,usage,logged}=await run([bad,good])
  assert.equal(out.machine_written,true)
  assert.equal(out.coherence.fallback,false)
  assert.equal(out.coherence.revised,true)
  assert.deepEqual(out.coherence.reasons,['body_mismatch'])
  assert.equal(model.doGenerateCalls.length,2)
  const prompt=JSON.parse(model.doGenerateCalls[1].prompt.find(m=>m.role==='user').content.find(c=>c.type==='text').text)
  assert.equal(prompt.revision.failures[0].rule,'body_mismatch')
  assert.equal(prompt.revision.failures[0].sentence,1)
  assert.match(prompt.revision.failures[0].claim,/NIAA/)
  assert.match(prompt.revision.failures[0].facts[0].text,/Indigenous Land and Sea Corporation.*1,048,448/)
  assert.equal(usage.coherence.writer_passes,2)
  assert.equal(usage.tokens.input,20)
  assert.equal(logged.filter(l=>l.kind==='writer_rejected').length,1)
})

test('a failed revision falls back once and keeps only rule codes in coherence',async()=>{
  const second=drafts.find(d=>d.id==='wrong_year').draft
  const {out,model}=await run([bad,second])
  assert.equal(model.doGenerateCalls.length,2)
  assert.equal(out.machine_written,false)
  assert.equal(out.coherence.fallback,true)
  assert.deepEqual(out.coherence.reasons,['body_mismatch','period_mismatch'])
  assert.ok(!JSON.stringify(out.coherence).includes('Matthew'))
})

test('revision identifies the original sentence and the relevant fact beyond the first four citations',async()=>{
  const input=makeInput(),template=input.facts[2]
  for(const [i,name] of ['Rowan Citizen','Morgan Citizen','Leslie Citizen'].entries()){
    const id=i+4,total=300000+id,text=`${name}, Chief Executive Officer at Indigenous Business Australia, received $${total.toLocaleString('en-AU')} in 2025-26.`
    input.facts.push({...template,id,text,source:{...template.source,resource:'extra-'+id,snippet:text,remuneration:{...template.source.remuneration,record_id:'extra-'+id,name,total,year:'2025-26'}}})
  }
  const draft={sentences:[{text:gap,facts:[]},{text:'Leslie Citizen received $9,999,999 at Indigenous Business Australia in 2025-26.',facts:[1,2,3,4,5,6]}]}
  const {model,out}=await run([draft,good],input)
  assert.equal(out.coherence.fallback,false)
  const prompt=JSON.parse(model.doGenerateCalls[1].prompt.find(m=>m.role==='user').content.find(c=>c.type==='text').text)
  assert.equal(prompt.revision.failures[0].sentence,2)
  assert.equal(prompt.revision.failures[0].facts[0].id,6)
  assert.match(prompt.revision.failures[0].facts[0].text,/Leslie Citizen.*300,006/)
})

test('JSON and missing-headline failures are revised with concrete diagnostics',async()=>{
  for(const [draft,rule] of [['not valid JSON','draft_json'],[{sentences:[{text:gap,facts:[]}]},'headline_missing']]){
    const {out,model}=await run([draft,good])
    assert.equal(out.machine_written,true)
    assert.equal(out.coherence.fallback,false)
    assert.ok(out.coherence.reasons.includes(rule))
    assert.equal(model.doGenerateCalls.length,2)
  }
})

test('a budget too small for revision publishes safe recovery without another request',async()=>{
  const {out,model}=await run([bad,good],makeInput(),400)
  assert.equal(model.doGenerateCalls.length,1)
  assert.equal(out.coherence.fallback,true)
  assert.ok(out.coherence.reasons.includes('body_mismatch'))
})

test('time, token, admission and provider failures have codes without user data',async()=>{
  const input=makeInput()
  for(const [extra,budget,reason] of [
    [{model:undefined},4000,'writer_unavailable'],
    [{tokens:1},4000,'writer_token_budget'],
    [{dailyBudget:{reserve:async()=>null}},4000,'writer_admission_denied'],
    [{model:new MockLanguageModelV4({doGenerate:()=>new Promise(()=>{})})},200,'writer_wall_budget'],
    [{model:new MockLanguageModelV4({doGenerate:()=>new Promise(()=>{})})},300,'writer_timeout'],
  ]){
    const original=console.log,logs=[];console.log=line=>logs.push(line)
    try{const out=await api.createAnswerWriter({...options(new MockLanguageModelV4({doGenerate:()=>response(good)})),...extra})(input,stats(),undefined,budget);assert.ok(out.coherence.reasons.includes(reason),JSON.stringify(out.coherence));assert.ok(logs.every(l=>!l.includes(input.question)))}finally{console.log=original}
  }
})

test('rounding is at most 0.5%, bound to the right owner and accompanied by a cited exact value',()=>{
  const input=makeInput(),exact=good.sentences[0]
  const check=text=>api.recordFigureFailures(input.question,api.verifyWrittenAnswer({sentences:[exact,{text,facts:[1]}]},input),input.facts)
  assert.deepEqual(check('Matthew Cameron-Smith received about $1,053,000 at ILSC in 2025-26.'),[])
  assert.ok(check('Matthew Cameron-Smith received about $1,054,000 at ILSC in 2025-26.').some(f=>f.rule==='figure_unbound'))
  assert.ok(check('Julie-Ann Guivarra received about $1,050,000 at NIAA in 2025-26.').length)
  const noCite=api.verifyWrittenAnswer({sentences:[{text:exact.text,facts:[]},{text:'Matthew Cameron-Smith received $1.05 million at ILSC in 2025-26.',facts:[1]}]},input)
  assert.ok(api.recordFigureFailures(input.question,noCite,input.facts).length,'an uncited exact amount cannot license rounding')
})

test('the remit fallback leads with the top person and keeps the caveat once across replay',async()=>{
  const {out}=await run([bad,bad])
  assert.match(out.answer.split('\n\n')[0],/Matthew Cameron-Smith.*1,048,448/)
  assert.doesNotMatch(out.answer,/;/)
  assert.ok(out.answer.includes('\n\n'))
  const unconfirmed=gap.slice(0,-1)+', so this compares the institutions rather than people’s identities.'
  const closed=api.closeWithUnconfirmed({...out,unconfirmed})
  assert.equal(closed.answer,out.answer)
  assert.equal(api.closeWithUnconfirmed(closed).answer,out.answer)
  const duplicate=api.groundAnswerPayload({...out,answer:out.answer+'\n\n'+unconfirmed},makeInput().question)
  assert.equal((duplicate.answer.match(/OPAX does not record/g)||[]).length,1)
})

test('logging clips generated claims and redacts an echoed question',()=>{
  const logs=[],original=console.log;console.log=line=>logs.push(JSON.parse(line))
  try{api.logWriterRejection('binding',[{rule:'figure_unbound',claim:makeInput().question+' '+ 'x'.repeat(500),sentence:1,facts:[]}],makeInput().question)}finally{console.log=original}
  assert.ok(logs[0].claims[0].includes('[question omitted]'))
  assert.ok(!JSON.stringify(logs).includes(makeInput().question))
  assert.ok(logs[0].claims[0].length<=160)
})
test.after(()=>{if(process.env.OPAX_WRITER_PROBE_REPORT)writeFileSync(process.env.OPAX_WRITER_PROBE_REPORT,JSON.stringify(report,null,2)+'\n')})
