import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {build} from 'esbuild'
const b=await build({stdin:{contents:"export {extractNamedScope,inferPeriod,runAgentic} from './src/agentic-ask';export * from './src/ask-constraints';export * from './src/research-response';export {resolvePartySubject} from './src/ask-party-subject';export {federalPartyRankingQuestion} from './src/ask-money-routing';export {agenticAskPayload} from './src/agentic-response';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm'})
const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'))
const roster=JSON.parse(fs.readFileSync(new URL('../public/parliamentarians.json',import.meta.url))),hanson=JSON.parse(fs.readFileSync(new URL('./fixtures/research-coherence-pauline.json',import.meta.url)))
const cases=[
 ['computed party owner','Who donated most to the party of the federal MP who made the most speeches about housing?','research'],
 ['pandemic review','Who gave the most money to Barnaby Joyce’s party during the pandemic?','research'],
 ['historical membership',"Who gave the most money to Barnaby Joyce's party when he was in the Nationals?",'research'],
 ['before pandemic',"Who gave the most money to Pauline Hanson's party before the pandemic?",'research'],
 ['election period',"Who gave the most money to Pauline Hanson's party around the last election?",'research'],
 ['lockdown period',"Who gave the most money to Pauline Hanson's party during lockdown?",'research'],
 ['extra adverb',"Who usually gives the most money to Pauline Hanson's party?",'research'],
 ['non-allowlisted funds',"Who funds Mark Butler's party?",'research'],
 ['allowlist financial year',"Who gave the most money to Pauline Hanson's party in 2013–14?",'research'],
 ['allowlist explicit federal',"Who gives the most money to Pauline Hanson's party in federal disclosures?",'research'],
 ['allowlist explicit state',"Top donors to the party of Pauline Hanson in Queensland disclosures?",'research'],
 ['historical affiliation review','Who gave the most money to Barnaby Joyce’s party in 2013?','research'],
 ['independent review','Who funds David Pocock’s party?','research'],
 ['common word review','Who funds the party of cash?','research'],
 ['exact production',"Who does Pauline Hanson's party take the most money from?",'answer'],
 ['canonical roster slug',"Who does pauline-hanson's party take the most money from?",'answer'],
 ['Hanson year',"Who gave the most money to Pauline Hanson's party in 2013?",'research'],
 ['surname only',"Who gives the most to Albanese's party",'research'],
 ['speech person',"What did Pauline Hanson's speech say?",'person'],
 ...["Who funds the party of price?","Who funds the party of wood?","Who funds the party of Cash?","Who funds Hanson's party?","Who funds Pauline Hanson's party in 2013–14?","Who funds Pauline Hanson's party from 2013-01-01 to 2013-06-30?","Who funds Pauline Hanson's party back then?","Who funds the party of Pauline Hanson last year?","Who funds Pauline Hanson's party in July?"].map(q=>[q,q,'research'])
]
for(const [label,question,decision] of cases)for(const sse of [false,true])for(const cache of [false,true])for(const fallback of [false,true])test(`strict party ${label} SSE=${sse} cache=${cache} fallback=${fallback}`,async()=>{
 const named=api.extractNamedScope(question,roster,null),scope=api.extractAskConstraints(question,api.inferPeriod(question),named)
 if(api.federalPartyRankingQuestion(question)){
  const forbidden=async()=>{throw Error('The family route cannot call a model')},asset=async path=>JSON.parse(fs.readFileSync(new URL('../public'+path,import.meta.url)))
  const run=await api.runAgentic(question,{asset,kb:forbidden,generate:forbidden,research:forbidden},async()=>{},10000,api.inferPeriod(question),{},named),out=api.agenticAskPayload(run,question)
  assert.equal(out.money_route,'federal-party-ranking-v1');assert.ok(['calculated','evidence_gap','needs_period','needs_scope'].includes(out.answer_status));if(out.answer_status==='calculated'){assert.match(out.answer,/largest source/);assert.match(out.answer,/\| Source \|/)}
  return
 }
 let payload
 if(decision==='research'){
  // Never a question back to the reader: the research model gets the question. Only one fully identified person
  // with a real current party, in a question with no year or period, has the party name substituted, and that
  // inferred party is the model's alone (the receipts table never takes it).
  assert.equal('partyClarification' in named,false)
  if(named.resolvedQuestion){assert.equal(named.inferredPartyModelOnly,true);assert.deepEqual(named.people,[]);assert.equal(named.parties.length,1);assert.doesNotMatch(named.resolvedQuestion,/[’']s party\b|\bthe party of\b/i);assert.deepEqual(api.inferPeriod(question).kind,'all')}
  else assert.equal(named.inferredPartyModelOnly,undefined)
  const asked=[],asset=async path=>{try{return JSON.parse(fs.readFileSync(new URL('../public'+path,import.meta.url)))}catch{return null}}
  const run=await api.runAgentic(question,{asset,kb:async()=>{throw Error('no lookup')},generate:async()=>{throw Error('no planner')},research:async(q,context)=>{asked.push(context.named);throw Error('research reached')}},async()=>{},10000,api.inferPeriod(question),{},named).catch(()=>null)
  assert.equal(asked.length,1);assert.equal(asked[0],named);assert.notEqual(run?.qualitative?.answer_decision,'clarification');assert.doesNotMatch(run?.answer??'',/Which party do you mean/i)
  return
 }else if(decision==='person'){
  assert.deepEqual(named.people,['Pauline Hanson']);assert.deepEqual(named.parties,[]);assert.equal(named.partyClarification,undefined)
  const answer='Pauline Hanson said “I support the bill.”'
  payload={answer,answer_decision:'answer',answer_scope:scope,sources:[{resource:'speech-1',kind:'speech',speaker:'Pauline Hanson',snippet:'I support the bill.',cited:true}],citations:{'speech-1/t/body/0':[[0,answer.length]]}}
 }else{
  assert.deepEqual(named.people,[]);assert.deepEqual(named.parties,['One Nation']);assert.equal(named.partyClarification,undefined)
  // Minimum checks: no ranking reconstruction; the money rule removes only the sentence whose figure the cited receipt holds for someone else.
  const first='Westpac Banking Corporation gave One Nation $161,787.',answer=first+' Avery Example received $126,996.'
  payload={answer,answer_decision:'answer',answer_scope:scope,sources:structuredClone(hanson.payload.sources).map(s=>({...s,cited:true})),citations:{'fact-1/t/body/0':[[0,first.length]],'fact-2/t/body/0':[[first.length+1,answer.length]]}}
 }
 if(fallback)payload={...payload,research:{mode:'planner',failure:'grounding'}}
 const headers={...(cache?{'x-opax-cache':'HIT'}:{}),...(sse?{'content-type':'text/event-stream'}:{})},response=sse?new Response('event: done\ndata: '+JSON.stringify(payload)+'\n\n',{headers}):Response.json(payload,{headers}),wire=await(await api.withAnswerLanguage(response,question)).text(),out=sse?JSON.parse(wire.match(/event: done\ndata: (.+)/)[1]):JSON.parse(wire)
 if(decision==='person'){assert.equal(out.answer,payload.answer);assert.ok(out.citations['speech-1/t/body/0'])}
 else{assert.equal(out.answer,'Westpac Banking Corporation gave One Nation $161,787.');assert.deepEqual(Object.keys(out.citations),['fact-1/t/body/0'])}
})
for(const alias of ['Avery Example','Avery Display','avery-example'])test(`full roster name/display/slug resolves: ${alias}`,()=>{
 const r={people:[{name:'Avery Example',full:'Avery Display',slug:'avery-example',party_now:'Greens'}]}
 assert.equal(api.resolvePartySubject(`Top donors to ${alias}'s party`,r).question,'Top donors to Greens')
})
// A subject the roster cannot settle leaves the question exactly as asked, for research.
const asAsked=(question,r)=>assert.deepEqual(api.resolvePartySubject(question,r),{question})
for(const label of ['Independent','independent','Unaffiliated','Not affiliated','None','',undefined])test(`a non-party affiliation is never substituted: ${label}`,()=>{
 asAsked("Who funds Avery Example's party?",{people:[{name:'Avery Example',party_now:label}]})
})
test('a bare roster surname cannot become a full identity',()=>{
 asAsked("Who funds Cash's party?",{people:[{name:'Cash',party_now:'Liberal'}]})
})
test('two roster identities with the same full display name cannot be chosen',()=>{
 asAsked("Who funds Avery Example's party?",{people:[{name:'Avery Example',pid:'one',party_now:'Greens'},{name:'Avery Example',pid:'two',party_now:'Greens'}]})
})

test('a longer unrecognised slug cannot match a known slug suffix',()=>{
 asAsked("Who funds fake-pauline-hanson's party?",roster)
})
test('a year or period keeps the question as asked: today\'s roster cannot date a party',()=>{
 const r={people:[{name:'Avery Example',party_now:'Greens'}]}
 for(const q of ["What did Avery Example's party say about housing in 2013?","What did Avery Example's party say about housing last year?","Top donors to Avery Example's party in 2019-20"])asAsked(q,r)
})
test('one identified person with a current party: the party is substituted for the research model only',()=>{
 const r={people:[{name:'Avery Example',party_now:'Greens'}]}
 assert.deepEqual(api.resolvePartySubject("What has Avery Example's party said about immigration?",r),{question:'What has Greens said about immigration?',modelOnly:true})
 assert.deepEqual(api.resolvePartySubject("Who funds Avery Example's party?",r),{question:'Who funds Greens?',modelOnly:true})
 const n=api.extractNamedScope("What has Pauline Hanson's party said about immigration?",roster,null)
 assert.deepEqual(n.parties,['One Nation']);assert.deepEqual(n.people,[]);assert.equal(n.inferredPartyModelOnly,true);assert.match(n.resolvedQuestion,/^What has .*One Nation said about immigration\?$/)
})

for(const question of ["Who gives the most money to Avery Example's party?","Which company donated the most to Avery Example's party?","Top donors to Avery Example's party", "Who does Avery Example's party take the most money from?"])test(`unqualified allowlist family: ${question}`,()=>{
 const out=api.resolvePartySubject(question,{people:[{name:'Avery Example',party_now:'Greens'}]})
 assert.equal(out.modelOnly,undefined);assert.equal(out.question,question.replace("Avery Example's party",'Greens'))
})
