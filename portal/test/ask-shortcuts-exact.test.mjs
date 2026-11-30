import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {build} from 'esbuild';import {MockLanguageModelV4} from 'ai/test';

// Research is the default. A deterministic shortcut answers before the research model only when the question is
// exactly what the shortcut covers; any other question reaches the model. Each test below runs route-mode Ask
// (runAgentic with the research loop) over the stored public data with a mock model, and counts its turns:
// 0 turns is an instant answer, 1 or more is a question the model was given.
const built=await build({stdin:{contents:"export * from './src/agentic-ask';export * from './src/agentic-response';export * from './src/research-loop';export * from './src/research-credit';export {identityAnswer} from './src/ask-identity';export {federalPartyMoneyAnswer,federalPartyRankingQuestion} from './src/ask-money-routing';export {exactRecordLookup} from './src/ask-exact-lookup';export {offScopeQuestion} from './src/ask-scope-intent';export {extractAskConstraints,constrainStep} from './src/ask-constraints';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',external:['node:*']});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const cache=new Map(),asset=async path=>{if(!cache.has(path)){let data=null;try{data=JSON.parse(readFileSync(new URL('../public'+path,import.meta.url),'utf8'))}catch{}cache.set(path,data)}return cache.get(path)};
const roster=await asset('/parliamentarians.json'),bills=await asset('/bills/index.json');
const reply=calls=>({content:calls,finishReason:{unified:'tool-calls',raw:'tool_calls'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]});
const decline=()=>reply([{type:'tool-call',toolName:'decline',toolCallId:'fixture',input:JSON.stringify({reason:'out_of_scope'})}]);
/** Route-mode Ask for one question. The mock model declines at once (so a refusal after a turn is the mock's own):
 *  what matters is whether the model was asked. */
async function ask(q){
 const model=new MockLanguageModelV4({doGenerate:decline});
 const research=Object.assign(api.createResearch({inputPrice:0.1,outputPrice:0.3,model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})},creditCooldown:api.createResearchCreditCooldown()}),{write:undefined});
 const deps={asset,origin:'https://opax.com.au',kb:async()=>({}),generate:async()=>{throw new Error('planner called')},research,onResearchFailure:async()=>{}};
 const run=await api.runAgentic(q,deps,async()=>{},40_000,api.inferPeriod(q),{},api.extractNamedScope(q,roster,bills)).catch(()=>null);
 return {turns:model.doGenerateCalls.length,run,prompt:model.doGenerateCalls.length?JSON.stringify(model.doGenerateCalls[0].prompt):''};
}
const reachesModel=async q=>{const out=await ask(q);assert.ok(out.turns>=1,`reached the model: ${q}`);assert.notEqual(out.run?.qualitative?.answer_decision,'clarification',q);return out};
const instant=async q=>{const out=await ask(q);assert.equal(out.turns,0,`instant: ${q}`);assert.equal(out.run?.answered,true,q);return out};
const identity=q=>api.identityAnswer({question:q},{origin:'https://opax.com.au',asset,kb:async()=>{throw Error('identity facts do not search speeches')}});

test('1. a party named through a person is researched, never answered with "Which party do you mean?"',async()=>{
 const said=await reachesModel("What has Pauline Hanson's party said about immigration?");
 assert.match(said.prompt,/One Nation/,'the roster party is given to the model');
 for(const q of ["What has Bob Katter's party said about sugar?","What did Barnaby Joyce's party say about water in 2013?","Who funds Mark Butler's party?","What has the party of the member for Kennedy said about ethanol?"]){
  const out=await reachesModel(q);
  assert.doesNotMatch(out.run?.answer??'',/Which party do you mean/i,q);
  // An inferred party is the model's alone: the receipts table is not the answer.
  assert.ok(!('money_route' in (out.run?.qualitative??{})),q);
 }
 // The exact donor-ranking grammar with the party's own name in it is still the calculator.
 const table=await instant("Who does Pauline Hanson's party take the most money from?");
 assert.equal(table.run.qualitative.money_route,'federal-party-ranking-v1');
});

test('2. only money verbs take the receipts table; support, back and prop up are researched',async()=>{
 for(const q of ['Who supported Labor in 2010?','Who supports Labor?','Who backs the Greens?','Who props up Labor?','Who sides with the Liberal Party?']){
  assert.equal(api.federalPartyRankingQuestion(q),null,q);
  await reachesModel(q);
 }
 for(const q of ['Who donated the most to Labor in 2023?','Who funds Labor?','Who bankrolls the Liberal Party?','Who gives the most money to the Greens?']){
  const out=await instant(q);
  assert.equal(out.run.qualitative.money_route,'federal-party-ranking-v1',q);assert.equal(out.run.qualitative.answer_status,'calculated',q);
 }
});

test('4. the roster answers present-tense identity questions; a year, date, period or past wording is researched',async()=>{
 const now=await identity('What party is Bob Katter in?');
 assert.equal(now.identity_fact,true);assert.match(now.answer,/^Bob Katter's recorded party is Katter's Australian Party\.$/);
 for(const q of ['What party was Bob Katter in in 1995?','Which party was Bob Katter with before?','Which electorate did Bob Katter represent in the 1990s?','Was Bob Katter ever in the Senate?']){
  assert.equal(await identity(q),null,q);
 }
 const dated=await reachesModel('What party was Bob Katter in in 1995?');
 assert.doesNotMatch(dated.run?.answer??'',/does not establish their party for the requested period/);
});

test('5a. the off-scope refusal needs a question with no public-record anchor at all',async()=>{
 for(const q of ['What was the result of the World Cup bid inquiry?','Did the committee report on the Olympics bid?','Which department paid for the cricket ground upgrade?','What did the royal commission recommend about medication in aged care?']){
  assert.equal(api.offScopeQuestion(q),false,q);
 }
 await reachesModel('What was the result of the World Cup bid inquiry?');
 for(const q of ['Who won the AFL grand final?','What is the best medicine to treat a migraine?']){
  assert.equal(api.offScopeQuestion(q),true,q);
  const out=await ask(q);assert.equal(out.turns,0,q);assert.equal(out.run.qualitative.answer_decision,'refusal',q);
 }
});

test('5a. a false premise opens a researched answer; it ends the answer only when the premise is the whole question',async()=>{
 const lookup=q=>api.exactRecordLookup(q,{asset,origin:'https://opax.com.au',kb:async()=>{throw Error('no retrieval')},generate:async()=>{throw Error('no model')}},api.inferPeriod(q),api.extractNamedScope(q,roster,bills));
 const passed=bills.bills.find(b=>b.status==='passed'&&b.title==='Statute Stocktake (Appropriations) Bill 2013');
 const researched=[
  [`Why was the ${passed.title} rejected by parliament?`,`${passed.title} passed parliament; it was not rejected.`],
  ['What did Peter Dutton do about housing as Prime Minister?',/^OPAX has no record of Peter Dutton serving as Prime Minister;/],
  ['What has Darren Chester done for the people of Oxley as their MP?','Darren Chester is recorded as the member for Gippsland, not Oxley.'],
 ];
 for(const [q,correction] of researched){
  const found=await lookup(q);
  assert.equal(found.terminal,false,q);
  if(typeof correction==='string')assert.equal(found.answer.answer,correction);else assert.match(found.answer.answer,correction);
  const out=await ask(q);
  assert.ok(out.turns>=1,`reached the model: ${q}`);
  // The mock model found nothing, so the checked correction stands as the answer; a model answer would follow it.
  assert.equal(out.run?.answered,true,q);assert.ok(out.run.answer.startsWith(found.answer.answer),q)
 }
 for(const q of ['When was Peter Dutton Prime Minister?','Is Darren Chester the member for Oxley?']){
  const found=await lookup(q);
  assert.equal(found.terminal,true,q);
  const out=await ask(q);assert.equal(out.turns,0,q);assert.equal(out.run.answer,found.answer.answer,q);
 }
});

test('5b. an agency-head ranking forces only the view: the body, position and year on the model\'s call stay',()=>{
 const q='Highest paid agency head in the Defence portfolio',scope={people:[],parties:[],bills:[],ambiguous:false,unresolved:false};
 const c=api.extractAskConstraints(q,api.inferPeriod(q),scope,{});
 assert.equal(c.agencyHeadRanking,true);
 const properties={view:{},body:{},position:{},year:{},person:{},min_total:{},limit:{}};
 const step=api.constrainStep({tool:'annual_reports',args:{view:'remuneration',body:'Department of Defence',position:'Secretary',year:'2023-24',limit:5}},c,properties);
 assert.deepEqual(step.args,{view:'agency_heads',body:'Department of Defence',position:'Secretary',year:'2023-24',limit:5});
 // A year the question names still wins over the model's.
 const dated=api.extractAskConstraints(q+' in 2022-23',api.inferPeriod(q),scope,{});
 assert.equal(api.constrainStep({tool:'annual_reports',args:{view:'remuneration',body:'Department of Defence',year:'2023-24'}},dated,properties).args.year,'2022-23');
});
