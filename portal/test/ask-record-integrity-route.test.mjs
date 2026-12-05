import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {StreamingResearchModel} from './fixtures/research-scripted-model.mjs'
import {loadWorker,offline} from './worker-harness.mjs'
import {budgetDatabase} from './fixtures/research-budget.mjs'
import {reviewBaselinePlugins} from './fixtures/review-baseline.mjs'
const restore=offline(),pending=[],ctx={waitUntil:p=>pending.push(p),passThroughOnException(){}}
const injected={name:'integrity-model',setup(b){b.onResolve({filter:/^@openrouter\/ai-sdk-provider$/},()=>({path:'model',namespace:'integrity'}));b.onLoad({filter:/.*/,namespace:'integrity'},()=>({contents:'export const createOpenRouter=()=>()=>globalThis.__researchModel;',loader:'js'}))}}
const h=await loadWorker(new URL('../src/index.ts',import.meta.url).pathname,new URL('../public',import.meta.url).pathname,ctx,{plugins:[...reviewBaselinePlugins(),injected]})
const daily=budgetDatabase()
Object.assign(h.env,{OPENROUTER_API_KEY:'fixture',RESEARCH_LOOP:'route',AGENTIC_ASK_MODE:'route',SA_HANSARD_FULL_TEXT:'true',COMMUNITY_DB:daily.db,ASK_LIMITER:{limit:async()=>({success:true})},MODEL_LIMITER:{limit:async()=>({success:true})}})
globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}}
globalThis.fetch=async()=>Response.json({resources:{},fulltext:{total:0,facets:{}}})
const usage={inputTokens:{total:10},outputTokens:{total:10}}
const calls=(name,args)=>({content:[{type:'tool-call',toolName:name,toolCallId:'call',input:JSON.stringify(args)}],finishReason:{unified:'tool-calls',raw:'tool_calls'},usage,warnings:[]})
const draft=(text,id=2)=>({content:[{type:'text',text:JSON.stringify({sentences:[{text,facts:[id]}]})}],finishReason:{unified:'stop',raw:'stop'},usage,warnings:[]})
const pay=['annual_reports',{view:'remuneration',body:'Australian Broadcasting Corporation',year:'2024-25',limit:2}]
const correct='David Anderson’s reported total remuneration at the Australian Broadcasting Corporation was $1,226,614 for 2024-25.'
async function ask(question,turns){
 let n=0;globalThis.__researchModel=new StreamingResearchModel({doGenerate:()=>{const turn=turns[n++];if(!turn)throw Error('writer unavailable');return turn}})
 const response=await h.fetch('/api/ask',{method:'POST',headers:{'content-type':'application/json','x-opax-nocache':'1'},body:JSON.stringify({question,kind:'all'})})
 const body=await response.json();while(pending.length)await Promise.all(pending.splice(0));daily.sqlite.exec('DELETE FROM research_daily_spend')
 assert.equal(response.status,200,JSON.stringify(body));return body
}
test('review real route: an ABC amount cannot be attributed to SBS',async()=>{
 const body=await ask('How much was the ABC managing director paid?',[calls(...pay),calls('answer',{facts:[2]}),draft('David Anderson’s reported total remuneration at Special Broadcasting Service was $1,226,614 for 2024-25.')])
 assert.doesNotMatch(body.answer,/Special Broadcasting Service|\bSBS\b/)
 assert.match(body.answer,/Australian Broadcasting Corporation/);assert.match(body.answer,/1,226,614/)
})
test('review real route: writer recovery chooses checked points once',async()=>{
 const body=await ask('How much was the ABC managing director paid?',[calls(...pay),calls('answer',{facts:[2],points:[{claim:correct,id:'fact-2',quote:'Managing Director'}]})])
 assert.equal((body.answer.match(/1,226,614/g)||[]).length,1,body.answer)
 assert.ok(body.answer.includes(correct))
})
test('review real route: a figureless missing-figures claim is replaced, not appended',async()=>{
 const body=await ask('How much was the ABC managing director paid?',[calls(...pay),calls('answer',{facts:[2],points:[{claim:'These records do not give the managing director’s remuneration.',id:'fact-2',quote:'Managing Director'}]})])
 assert.doesNotMatch(body.answer,/do not give/);assert.match(body.answer,/1,226,614/)
})
test('review real route: the 19 June 2023 bill facts appear once after writer failure',async()=>{
 const bills=JSON.parse(readFileSync(new URL('../public/bills/index.json',import.meta.url))).bills.filter(b=>b.introduced==='2023-06-19'&&b.jurisdiction==='federal')
 assert.ok(bills.length)
 const points=bills.map(b=>({claim:`${b.title} was introduced on 19 June 2023.`,id:'fact-1',quote:'introduced'}))
 const body=await ask('Which federal bills were introduced on 19 June 2023?',[calls('count_records',{record_type:'bills',date:'2023-06-19',include_records:true}),calls('answer',{facts:[1],points})])
 for(const bill of bills)assert.equal(body.answer.split(bill.title).length,2,body.answer)
})
test.after(()=>{restore();daily.close()})
