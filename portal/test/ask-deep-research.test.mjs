// Deep research: the model decides how deep a question goes, inside raised ceilings. A scripted model, no provider
// or network calls. What is checked: an investigation runs on until the model answers, a run that never stops is
// stopped at the ceilings and still answers from what it holds, a lookup ends after one round, the model is told its
// budget, and the time ceilings sit inside what the shipped apps wait for.
import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {MockLanguageModelV4} from 'ai/test'

const built=await build({stdin:{contents:"export * from './src/agentic-ask';export * from './src/research-loop';export * from './src/ask-budgets';export * from './src/ask-caller-budget';export {createResearchCreditCooldown} from './src/research-credit';export {inferPeriod} from './src/ask-period';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',logLevel:'silent'})
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'))

const scope={people:[],parties:[],bills:[],ambiguous:false,unresolved:false}
const call=(name,args,id='fixture')=>({type:'tool-call',toolName:name,toolCallId:id,input:JSON.stringify(args)})
const reply=calls=>({content:calls,finishReason:{unified:'tool-calls',raw:'tool_calls'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]})
const choice=c=>c.toolChoice?.type==='tool'?c.toolChoice.toolName:c.toolChoice?.type
const passage='The department paid about $30 million for the Leppington Triangle land, ten times its value, the Auditor-General found.'
/** A loop over a corpus where every search finds one new speech, so research always holds evidence and is never out of leads. */
function fixture(model,options={}){
  let finds=0,plannerCalls=0
  const events=[]
  const deps={asset:async()=>null,
    kb:async path=>{
      if(path!=='/find')return {fulltext:{total:100,facets:{'/u/o':{'/u/o/Taylor Example':87,'/u/o/Pat Example':13}}}}
      const n=++finds,rid=n.toString(16).padStart(32,'0'),pid=`${rid}/t/body/0-${passage.length}`
      return {resources:{[rid]:{slug:'speech-'+n,title:'Leppington Triangle, part '+n,fields:{body:{paragraphs:{[pid]:{text:passage}}}}}}}
    },
    generate:async()=>{plannerCalls++;throw new Error('the old planner must not run')},
    research:Object.assign(api.createResearch({inputPrice:0.1,outputPrice:0.3,model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})},creditCooldown:api.createResearchCreditCooldown(),readRecord:async()=>({text:passage,speaker:'Jordan Sample'}),...options}),{write:undefined})}
  const progress=async(event,data)=>{events.push({event,data})}
  return {deps,events,run:q=>api.runAgentic(q,deps,progress,api.ASK_HARD_WALL_MS,api.inferPeriod(q),{},scope),get plannerCalls(){return plannerCalls},get finds(){return finds}}
}
const investigation='How did the Leppington Triangle land purchase happen, who approved it and what did the Auditor-General and the parliament say about it?'
const search=i=>reply([call('search',{query:'Leppington Triangle angle '+i},'s'+i)])
const answer=reply([call('answer',{points:[{claim:'The department paid about $30 million for the Leppington Triangle, ten times its value, the Auditor-General found.'}]},'done')])
const toolResults=c=>c.prompt.filter(m=>m.role==='tool').flatMap(m=>m.content).map(part=>JSON.stringify(part))

test('the deep tier: 20 rounds, 40 calls, US$1, and time inside what the shipped apps wait for',()=>{
  assert.deepEqual([api.ASK_MAX_ROUNDS,api.ASK_MAX_TOOL_CALLS,api.ASK_MAX_MODEL_USD],[20,40,1])
  assert.deepEqual(api.researchLimits({}),{rounds:20,wallMs:api.ASK_HARD_WALL_MS,tokens:api.ASK_DEFAULT_TOKENS})
  // Every app build in the stores gives up 120 s after the question is sent unless answer text has arrived, and
  // the research route sends its answer at the end. Research plus writing, and the whole request, stay under that.
  const APP_DEADLINE_MS=120_000,APP_STALL_MS=85_000
  assert.ok(api.ASK_HARD_WALL_MS>=90_000&&api.ASK_HARD_WALL_MS<api.ASK_TOTAL_WALL_MS)
  assert.ok(api.ASK_TOTAL_WALL_MS<=APP_DEADLINE_MS-8_000,'eight seconds for the network either side')
  // One tool call cannot outlast the apps' stall timer, which the "reading" status of the next model turn resets.
  assert.ok(api.ASK_TOOL_WALL_MS<APP_STALL_MS)
  // The older planner route keeps its own, shorter allowance.
  assert.deepEqual([api.AGENTIC_BUDGET_MS,api.AGENTIC_MAX_STEPS],[60_000,16])
  // An operator override can lower a ceiling and never raise it.
  assert.deepEqual(api.researchLimits({steps:8,wallMs:60_000,tokens:256_000}),{rounds:8,wallMs:60_000,tokens:256_000})
  assert.deepEqual(api.researchLimits({steps:99,wallMs:999_999,tokens:99_999_999}),{rounds:20,wallMs:api.ASK_HARD_WALL_MS,tokens:api.ASK_MAX_TOKENS})
})

test('the routed fallback fits in what is left of the whole request, not a fresh 90 seconds',()=>{
  const arrived=1_000_000,end=api.requestEndMs(arrived,undefined,true)
  assert.equal(end,arrived+api.ASK_TOTAL_WALL_MS)
  // A caller's own deadline can only shorten it, and the older planner route has no such end.
  assert.deepEqual([api.requestEndMs(arrived,arrived+50_000,true),api.requestEndMs(arrived,arrived+500_000,true),api.requestEndMs(arrived,undefined,false)],[arrived+50_000,end,undefined])
  assert.equal(api.fallbackAllowanceMs(end,arrived+10_000),90_000,'research that failed fast leaves the fallback its usual time')
  assert.equal(api.fallbackAllowanceMs(end,arrived+api.ASK_HARD_WALL_MS),api.ASK_TOTAL_WALL_MS-api.ASK_HARD_WALL_MS)
  assert.ok(api.fallbackAllowanceMs(end,arrived+api.ASK_HARD_WALL_MS-8_000)>=api.ASK_FALLBACK_FLOOR_MS,'a fallback started near the end still has its floor')
  assert.equal(api.fallbackAllowanceMs(end,end+5_000),0)
})

test('a long run keeps the writer its time: ten seconds of a 100 s wall, so the answer is written, not listed',()=>{
  // The writer's own cap is 8 s. With the old flat 4 s, research that ran to its wall left the writer too little and the
  // answer fell back to record lines.
  assert.equal(api.writingReserveMs(api.ASK_HARD_WALL_MS),10_000)
  assert.equal(api.researchPhaseWallMs(api.ASK_HARD_WALL_MS),90_000)
  assert.ok(api.writingReserveMs(api.ASK_HARD_WALL_MS)>=8_000)
  // Short runs (a caller with little time, the older 60 s route) keep what they had or a little more.
  assert.deepEqual([12_000,15_000,30_000,60_000].map(api.writingReserveMs),[4_000,4_000,4_000,6_000])
  assert.deepEqual([12_000,15_000].map(api.researchPhaseWallMs),[8_000,11_000])
  assert.equal(api.writingReserveMs(6_000),3_000,'never more than half')
  assert.equal(api.researchPhaseWallMs(500),500)
})

test('an investigation keeps researching until the model answers: thirteen rounds, nothing forces it sooner',async()=>{
  const rounds=12,model=new MockLanguageModelV4({doGenerate:[...Array.from({length:rounds},(_,i)=>search(i)),answer]})
  const f=fixture(model),run=await f.run(investigation)
  assert.equal(run.answered,true,JSON.stringify(run.research))
  assert.equal(run.research.mode,'loop');assert.equal(run.research.failure,undefined);assert.equal(f.plannerCalls,0)
  assert.equal(model.doGenerateCalls.length,rounds+1)
  assert.equal(run.research.rounds,rounds+1)
  assert.equal(f.finds,rounds,'every search ran')
  assert.match(run.answer,/ten times its value/)
  // From the first evidence on, each turn left the model free to answer or go on; none named a tool for it.
  assert.equal(choice(model.doGenerateCalls[0]),'required')
  for(const c of model.doGenerateCalls.slice(1))assert.equal(choice(c),'auto')
  // Past the old ceiling of 8 rounds and still going.
  assert.ok(run.research.trail.some(t=>t.round>8&&t.tool==='search'&&t.ok))
})

test('the model is told its budget once, and what it has used and has left on every result',async()=>{
  const model=new MockLanguageModelV4({doGenerate:[search(0),search(1),search(2),answer]})
  const f=fixture(model);await f.run(investigation)
  const first=model.doGenerateCalls[0].prompt
  const system=first.find(m=>m.role==='system').content
  assert.ok(system.includes(api.RESEARCH_DEPTH_RULE))
  assert.match(api.RESEARCH_DEPTH_RULE,/You decide how deep to go\./)
  assert.match(api.RESEARCH_DEPTH_RULE,/A lookup of one figure, date, name, vote or record is done in one or two rounds/)
  assert.match(api.RESEARCH_DEPTH_RULE,/An investigation keeps going/)
  assert.match(api.RESEARCH_DEPTH_RULE,/answer from what you hold/)
  assert.doesNotMatch(api.RESEARCH_DEPTH_RULE,/\b(?:never|do not|don't|must not)\b/i,'the rule says what to do')
  // The system prompt is the same bytes on every turn, so the provider's prompt cache holds across a long run.
  for(const c of model.doGenerateCalls)assert.equal(c.prompt.find(m=>m.role==='system').content,system)
  const request=JSON.stringify(first.filter(m=>m.role==='user'))
  assert.match(request,/budget\W+rounds\W+20\W+calls\W+40\W+wall_ms\W+\d+\W+lookup_target_ms\W+30000/)
  assert.doesNotMatch(JSON.stringify(model.doGenerateCalls.map(c=>c.prompt)),/answer_target/)
  // Round by round: what is used, what is left.
  for(const [turn,used] of [[1,1],[2,2],[3,3]]){
    const latest=toolResults(model.doGenerateCalls[turn]).at(-1)
    assert.match(latest,new RegExp(`rounds_used\\W+${used}\\W+remaining_rounds\\W+${20-used}\\W+remaining_calls\\W+${40-used}\\W+remaining_ms\\W+\\d+`),latest.slice(0,300))
  }
})

test('a model that never stops is stopped at the round ceiling and answers from what it holds',async()=>{
  // Twenty rounds of searching; on the twentieth turn the loop takes the tools away and the model writes the answer.
  const said='The department paid about $30 million for the Leppington Triangle, ten times its value.'
  const text={content:[{type:'text',text:JSON.stringify({points:[{claim:said}]})}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]}
  let turn=0
  const model=new MockLanguageModelV4({doGenerate:options=>{turn++;return options.toolChoice?.type==='none'?text:search(turn)}})
  const f=fixture(model),run=await f.run(investigation)
  assert.equal(run.answered,true,JSON.stringify(run.research))
  assert.equal(f.plannerCalls,0)
  assert.equal(model.doGenerateCalls.length,api.ASK_MAX_ROUNDS,'no turn past the ceiling')
  assert.deepEqual(model.doGenerateCalls.map(choice),[...Array.from({length:api.ASK_MAX_ROUNDS-1},(_,i)=>i?'auto':'required'),'none'])
  assert.equal(f.finds,api.ASK_MAX_ROUNDS-1)
  assert.match(run.answer,/ten times its value/)
  assert.doesNotMatch(run.answer,/budget|ran out|limit/i)
})

test('a model that never stops is stopped at the call ceiling: the forty-first call is refused and research answers',async()=>{
  // Five searches a round reach forty calls in eight rounds; the next turn is the answer turn.
  let turn=0
  const said={content:[{type:'text',text:JSON.stringify({points:[{claim:'The Auditor-General found the land was bought for ten times its value.'}]})}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]}
  const model=new MockLanguageModelV4({doGenerate:options=>{turn++;return options.toolChoice?.type==='none'?said:reply(Array.from({length:5},(_,i)=>call('search',{query:`Leppington Triangle ${turn}-${i}`},`s${turn}-${i}`)))}})
  const f=fixture(model),run=await f.run(investigation)
  assert.equal(run.answered,true,JSON.stringify(run.research))
  assert.equal(f.finds,api.ASK_MAX_TOOL_CALLS,'exactly forty lookups ran')
  assert.equal(model.doGenerateCalls.length,9,'eight rounds of five calls, then the answer turn')
  assert.equal(choice(model.doGenerateCalls.at(-1)),'none')
  assert.equal(run.research.trail.filter(t=>t.tool==='search').length,api.ASK_MAX_TOOL_CALLS)
})

test('a lookup finishes after one round: one record read, then the answer, and no further model calls',async()=>{
  const question='Who speaks most about gambling in NSW across the whole record?'
  const model=new MockLanguageModelV4({doGenerate:[reply([call('count_speeches',{topic:'gambling',state:'nsw',group_by:'speaker'},'a')]),reply([call('finish',{facts:[1]},'b')])]})
  const f=fixture(model),started=Date.now(),run=await f.run(question)
  assert.equal(run.answered,true,JSON.stringify(run.research))
  assert.equal(model.doGenerateCalls.length,2)
  assert.equal(run.research.rounds,2)
  assert.deepEqual(run.research.trail.filter(t=>t.tool==='count_speeches').map(t=>t.round),[1])
  assert.match(run.answer,/Taylor Example: 87/)
  assert.equal(f.plannerCalls,0)
  assert.ok(Date.now()-started<2_000,'a lookup does not wait on any ceiling')
  // After its one record the model was told what it had left: nearly all of it.
  assert.match(toolResults(model.doGenerateCalls[1]).at(-1),/rounds_used\W+1\W+remaining_rounds\W+19\W+remaining_calls\W+39/)
})

test('a long run keeps the apps alive: a "reading" status each model turn and a step event each lookup, in the shipped shapes',async()=>{
  const rounds=10,model=new MockLanguageModelV4({doGenerate:[...Array.from({length:rounds},(_,i)=>search(i)),answer]})
  const f=fixture(model);await f.run(investigation)
  const status=f.events.filter(e=>e.event==='status')
  // Every shipped app build resets its 85 s stall timer on this phase; one arrives before each model call.
  assert.equal(status.filter(e=>e.data.phase==='reading').length,rounds+1)
  for(const e of status.filter(e=>e.data.phase==='reading'))assert.deepEqual(Object.keys(e.data),['phase'])
  // Each lookup is announced and closed with the step shape the web page and the current app read.
  const steps=status.filter(e=>e.data.phase==='step').map(e=>e.data.step)
  assert.ok(steps.length>=2*rounds,String(steps.length))
  for(const step of steps){
    assert.equal(typeof step.id,'number');assert.ok(['Searching the record','Checking the answer'].includes(step.label),step.label);assert.ok(['running','done','failed'].includes(step.state),step.state)
    assert.ok(Object.keys(step).every(key=>['id','label','arg','state','results','tool','round','ms'].includes(key)),Object.keys(step).join(','))
  }
  assert.deepEqual([...new Set(steps.filter(s=>s.state==='done'&&s.label==='Searching the record').map(s=>s.round))],Array.from({length:rounds},(_,i)=>i+1),'the reader sees the rounds go by')
  // Only event types the shipped decoders already know.
  assert.ok(f.events.every(e=>['status','delta','retry','research_sentences','research_sentence'].includes(e.event)),[...new Set(f.events.map(e=>e.event))].join(','))
})

test('time, not rounds: near the wall the next turn is the answer turn, written from what research holds',async()=>{
  const now=Date.now
  let advanced=0,turn=0
  Date.now=()=>now()+advanced
  try{
    const said={content:[{type:'text',text:JSON.stringify({points:[{claim:'The Auditor-General found the land was bought for ten times its value.'}]})}],finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]}
    const model=new MockLanguageModelV4({doGenerate:options=>{
      turn++
      if(options.toolChoice?.type==='none')return said
      // The third round returns with under six seconds of research time left.
      if(turn===3)advanced=api.researchPhaseWallMs(api.ASK_HARD_WALL_MS)-4_000
      return search(turn)
    }})
    const f=fixture(model),run=await f.run(investigation)
    assert.equal(run.answered,true,JSON.stringify(run.research))
    assert.deepEqual(model.doGenerateCalls.map(choice),['required','auto','auto','none'])
    assert.match(run.answer,/ten times its value/)
  }finally{Date.now=now}
})
