import test from 'node:test'
import assert from 'node:assert/strict'
import {StreamingResearchModel} from './fixtures/research-scripted-model.mjs'
import {loadWorker,offline} from './worker-harness.mjs'
import {budgetDatabase} from './fixtures/research-budget.mjs'
import {gap,question} from './fixtures/writer-realistic-drafts.mjs'

const restore=offline(),pending=[],ctx={waitUntil:p=>pending.push(p),passThroughOnException(){}}
const injected={name:'writer-revision-model',setup(b){b.onResolve({filter:/^@openrouter\/ai-sdk-provider$/},()=>({path:'model',namespace:'revision'}));b.onLoad({filter:/.*/,namespace:'revision'},()=>({contents:'export const createOpenRouter=()=>()=>globalThis.__researchModel;',loader:'js'}))}}
const h=await loadWorker(new URL('../src/index.ts',import.meta.url).pathname,new URL('../public',import.meta.url).pathname,ctx,{plugins:[injected]})
const daily=budgetDatabase()
Object.assign(h.env,{OPENROUTER_API_KEY:'fixture',RESEARCH_LOOP:'route',AGENTIC_ASK_MODE:'route',COMMUNITY_DB:daily.db,ASK_LIMITER:{limit:async()=>({success:true})},MODEL_LIMITER:{limit:async()=>({success:true})}})
globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}}
globalThis.fetch=async()=>Response.json({resources:{},fulltext:{total:0,facets:{}}})
const reply=content=>({content,finishReason:{unified:content[0].type==='tool-call'?'tool-calls':'stop',raw:'stop'},usage:{inputTokens:{total:20},outputTokens:{total:20}},warnings:[]})
async function ask(revisionSucceeds){
  let writes=0
  globalThis.__researchModel=new StreamingResearchModel({doGenerate:options=>{
    const text=options.prompt.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(c=>c.type==='text').map(c=>c.text)).find(t=>t.startsWith('{'))
    const prompt=JSON.parse(text)
    if(!prompt.facts)return reply([{type:'tool-call',toolName:'answer',toolCallId:'finish',input:JSON.stringify({facts:prompt.prior_records.flatMap(r=>r.facts.filter(f=>f.remuneration).map(f=>f.id)),unconfirmed:gap.slice(0,-1)+', so this compares the institutions rather than people’s identities.'})}])
    const first=prompt.facts.find(f=>f.remuneration&&!f.remuneration.ranking_excluded),r=first.remuneration
    const bad=++writes===1||!revisionSucceeds
    const answer=bad?`${r.name} received $9,999,999 at ${r.body} in ${r.year}.`:`${r.name}, ${r.position} at ${r.body}, received $${r.total.toLocaleString('en-AU')} in ${r.year}.`
    return reply([{type:'text',text:JSON.stringify({answer_decision:'answer',sentences:[{text:answer,facts:[first.id]},{text:gap,facts:[]}]})}])
  }})
  const response=await h.fetch('/api/ask?stream=1',{method:'POST',headers:{'content-type':'application/json','x-opax-nocache':'1'},body:JSON.stringify({question,kind:'all'})})
  const wire=await response.text()
  while(pending.length)await Promise.all(pending.splice(0))
  daily.sqlite.exec('DELETE FROM research_daily_spend')
  assert.equal(response.status,200)
  const frames=wire.trim().split(/\n\n/).map(block=>({event:/^event: (.+)$/m.exec(block)?.[1],data:JSON.parse(/^data: (.+)$/m.exec(block)[1])}))
  const done=frames.findLast(f=>f.event==='done')?.data
  assert.ok(done,wire.slice(-2000))
  assert.equal(writes,2)
  assert.doesNotMatch(done.answer,/9,999,999/)
  assert.equal((done.answer.match(/OPAX does not record/g)||[]).length,1)
  assert.ok(done.coherence.reasons.includes('figure_unbound'),JSON.stringify(done.coherence))
  assert.ok(!JSON.stringify(done.coherence).includes('Matthew'))
  return done
}
test('the real done event exposes rejection codes and labels an accepted revision as machine-written',async()=>{
  const done=await ask(true)
  assert.equal(done.machine_written,true)
  assert.equal(done.coherence.fallback,false)
  assert.equal(done.coherence.revised,true)
})
test('the real done event exposes rejection codes when both drafts fail and deduplicates the caveat',async()=>{
  const done=await ask(false)
  assert.equal(done.machine_written,false)
  assert.equal(done.coherence.fallback,true)
  assert.doesNotMatch(done.answer,/;/)
})
test.after(()=>{restore();daily.close()})
