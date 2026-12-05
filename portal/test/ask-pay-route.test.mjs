import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {MockLanguageModelV4} from 'ai/test';

// Route-mode Ask: a set-rate pay question the calculator covers in full is answered by paid_answer before
// any model turn; reported pay ("total remuneration in 2024-25"), allowances and expenses, "public servant"
// rankings and rankings narrowed to a body or portfolio go on to the loop, where paid_answer and
// annual_reports are tools. Every
// fixture reads the stored public data (pay.json, pay-offices.json, the annual-report projection) and
// the mock model fails the test if a set-rate question reaches it.
const built=await build({stdin:{contents:"export * from './src/agentic-ask';export * from './src/agentic-response';export * from './src/research-loop';export * from './src/research-credit';export {groundAnswerPayload} from './src/research-grounding';export {calculatedPayAnswer} from './src/research-response';export {routedPayAnswer} from './src/ask-pay-route';export {paidAnswer} from './src/ask-pay';export {extractAskConstraints} from './src/ask-constraints';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'browser',format:'esm',external:['node:*']});
const api=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const asset=async path=>{try{return JSON.parse(await readFile(new URL('../public'+path,import.meta.url),'utf8'))}catch{return null}};
const emptyScope={people:[],parties:[],bills:[],ambiguous:false,unresolved:false};
const reply=calls=>({content:calls,finishReason:{unified:'tool-calls',raw:'tool_calls'},usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},warnings:[]});
const call=(name,args)=>({type:'tool-call',toolName:name,toolCallId:'fixture',input:JSON.stringify(args)});
function routed(responses=()=>{throw new Error('a set-rate pay question reached the model')}){
 const model=new MockLanguageModelV4({doGenerate:responses});
 const research=Object.assign(api.createResearch({inputPrice:0.1,outputPrice:0.3,model,modelBudgetSpent:async()=>false,dailyBudget:{reserve:async()=>({settle:async()=>{}})},creditCooldown:api.createResearchCreditCooldown()}),{write:undefined});
 const deps={asset,origin:'https://opax.com.au',kb:async()=>({}),generate:async()=>{throw new Error('planner called')},research,onResearchFailure:async()=>{}};
 return {model,run:q=>api.runAgentic(q,deps,async()=>{},40_000,api.inferPeriod(q),{},emptyScope)};
}
// What the reader gets in route mode, as index.ts finishes it: a calculated pay answer is shown as the calculator wrote it.
const shown=(run,q)=>{const p=api.agenticAskPayload(run,q);assert.equal(api.calculatedPayAnswer(p),true);return p};
const sentences=text=>text.replace(/\*\*/g,'').split('\n\n')[0].match(/[^.!?]+[.!?]+(?=\s|$)/g).slice(0,2).map(s=>s.trim());
const bounds=p=>{for(const ranges of Object.values(p.citations))for(const [a,b] of ranges)assert.ok(a>=0&&b>a&&b<=Array.from(p.answer).length,`${a}-${b}`)};

test('"Who is the highest paid agency head?" leads with the annual reports, company heads included, then the set rates',async()=>{
 const f=routed(),q='Who is the highest paid agency head?',run=await f.run(q);
 assert.equal(f.model.doGenerateCalls.length,0);
 assert.deepEqual(run.steps.map(s=>s.tool),['paid_answer']);
 const p=shown(run,q);
 assert.equal(p.pay_reported,true);
 const [first,second]=sentences(p.answer);
 assert.equal(first,'Paul Graham, Group CEO & MD of the Australian Postal Corporation, was the highest paid agency head in the 2024-25 annual reports: $3,302,619 in total remuneration.');
 assert.match(second,/^Next are [^.]+ of Snowy Hydro Limited \(\$2,060,925\) and /);
 // The lead says what the figures are and gives the highest set rate beside them.
 const lead=p.answer.split('\n\n')[0];
 assert.match(lead,/including the heads of government companies whose pay the Remuneration Tribunal does not set\. Of the offices the Tribunal pays, the Secretary of the Department of the Prime Minister and Cabinet has the highest rate: \$1,035,690 a year\.$/);
 // The annual-report table: ten heads, each cited to its body's annual report; a business unit's chief is not among them.
 assert.match(p.answer,/\| 1 \| Paul Graham \| Group CEO & MD \| Australian Postal Corporation \| \$3,302,619 \|/);
 const reportedRows=p.answer.split('\n').filter(l=>/^\| \d+ \| .* \| \$[\d,]+ \|$/.test(l)&&l.split('|').length===7);
 assert.equal(reportedRows.length,10);
 assert.doesNotMatch(p.answer,/Chief Executive Officer Retail/);
 const report=p.sources.find(s=>/^Australian Postal Corporation annual report 2024-25$/.test(s.title));
 assert.ok(report,'the annual report is a source');assert.match(report.snippet,/\$3,302,619/);
 assert.ok(p.citations[report.resource]?.length);
 assert.ok(p.sources.filter(s=>/annual report 2024-25$/.test(s.title)).length>=10);
 // The set rates follow, cited to the Remuneration Tribunal determinations on the FRL.
 assert.ok(p.answer.indexOf('**Reported in the 2024-25 annual reports.**')<p.answer.indexOf('**Rates as at '));
 assert.ok(p.sources.some(s=>/legislation\.gov\.au\/F\d{4}L\d{5}/.test(s.url)&&s.cited));
 assert.match(p.answer,/\| 1 \| Secretary of the Department of the Prime Minister and Cabinet \| Level 1 \| \$1,035,690 \|/);
 bounds(p);
});

const assets={fetch:async request=>{const data=await asset(new URL(request.url).pathname);return data?Response.json(data):new Response('',{status:404})}};
// The model is reached, and the calculator is not the answer before it. The mock model declines at once.
async function researched(q){
 assert.equal(await api.routedPayAnswer({question:q},{asset,origin:'https://opax.com.au'}),null,q);
 const f=routed(()=>reply([call('decline',{reason:'out_of_scope'})])),run=await f.run(q).catch(()=>null);
 assert.ok(f.model.doGenerateCalls.length>=1,q);assert.ok(!run?.steps.some(s=>s.tool==='paid_answer'),q);
 return JSON.stringify(f.model.doGenerateCalls[0].prompt);
}

test('"Who is the highest paid public servant?" is researched: "public servant" is wider than the offices the Tribunal pays',async()=>{
 const q='Who is the highest paid public servant?',prompt=await researched(q);
 // The annual-report rows are read for the model before its first turn, and paid_answer is a tool it can call.
 assert.match(prompt,/prior_records/);assert.match(prompt,/Paul Graham/);assert.match(prompt,/paid_answer gives the rate the Remuneration Tribunal sets/);
 // The calculator itself, when the model calls it, keeps the set rate first: a company chief executive is not a public servant.
 const p=await api.paidAnswer({question:q},assets);
 assert.match(p.answer,/^\*\*The Secretary of the Department of the Prime Minister and Cabinet is the highest paid public servant: /);
});

test('pay questions that ask for more than the set rate reach the model',async()=>{
 for(const q of ['How much do senators get paid in allowances and expenses?','What travel entitlements do MPs get on top of their salary?','How much are MPs paid including electorate allowance?','Who is the highest paid bureaucrat?','Highest paid agency head in the Defence portfolio','Who is the highest paid agency head in the Health portfolio?','How much did the Prime Minister earn in 1975?'])await researched(q);
});

test('pay questions the rate tables cover in full stay instant',async()=>{
 for(const q of ['How much is a federal backbencher paid?','Who is the highest paid agency head?',"What is the Commonwealth Ombudsman's salary?",'What is the base salary of an MP?','Who is the highest paid politician?',"What is the Prime Minister's salary?",'Who are the top 5 highest paid agency heads?','Top 10 highest paid departmental secretaries','How much did the Prime Minister earn in 2015?']){
  const f=routed(),run=await f.run(q);
  assert.equal(f.model.doGenerateCalls.length,0,q);assert.deepEqual(run.steps.map(s=>s.tool),['paid_answer'],q);
 }
});

test('"How much is a federal backbencher paid?" answers in full sentences from the determination',async()=>{
 const f=routed(),q='How much is a federal backbencher paid?',run=await f.run(q);
 assert.equal(f.model.doGenerateCalls.length,0);
 const p=shown(run,q);
 assert.deepEqual(sentences(p.answer),['A federal backbencher’s base salary is $239,270 a year, for senators and members alike, since 1 July 2025.','Ministers and other office holders receive an additional percentage of base on top, from 3% to 160% for the Prime Minister.']);
 // Each source snippet stands as a sentence on its own: no "Base salary $239,270 (section 7)." fragments.
 const determination=p.sources.find(s=>/section 7/.test(s.snippet));
 assert.equal(determination.snippet,'A federal backbencher’s base salary is $239,270 a year, since 1 July 2025 (Remuneration Tribunal determination, section 7).');
 assert.ok(p.sources.some(s=>s.snippet==='Ministers and other office holders receive an additional salary on top of the base, set as a percentage of the base salary.'));
 for(const s of p.sources)assert.doesNotMatch(s.snippet,/^Base salary \$|^The additional salary of each/);
 bounds(p);
});

test('"What is the Commonwealth Ombudsman\'s salary?" is the office\'s set rate, with the possessive read as the name',async()=>{
 const f=routed(),q="What is the Commonwealth Ombudsman's salary?",run=await f.run(q);
 assert.equal(f.model.doGenerateCalls.length,0);
 const p=shown(run,q);
 const [first,second]=sentences(p.answer);
 assert.equal(first,'The Commonwealth Ombudsman is paid $533,550 a year in total remuneration, as at 22 October 2026.');
 assert.match(second,/^The determination names Iain Anderson as the holder \(s 15, Table 3B item \d+\)\.$/);
 assert.ok(p.sources.some(s=>/^Commonwealth Ombudsman: \$533,550 a year in total remuneration, s 10/.test(s.snippet)&&/legislation\.gov\.au/.test(s.url)));
 bounds(p);
});

test('"Highest paid public servant in 2024-25 by total remuneration?" is reported pay: the loop reads annual_reports first',async()=>{
 const q='Highest paid public servant in 2024-25 by total remuneration?';
 assert.equal(await api.routedPayAnswer({question:q},{asset,origin:'https://opax.com.au'}),null);
 const c=api.extractAskConstraints(q,api.inferPeriod(q),emptyScope,{});
 assert.equal(c.agencyHeadRanking,true);assert.equal(c.remunerationYear,'2024-25');
 // The mock model declines at once; what matters is what research ran before it.
 const f=routed(()=>reply([call('decline',{reason:'out_of_scope'})])),run=await f.run(q);
 assert.ok(f.model.doGenerateCalls.length>=1);
 const prompt=JSON.stringify(f.model.doGenerateCalls[0].prompt);
 assert.match(prompt,/prior_records/);assert.match(prompt,/agency-head remuneration rows for 2024-25/);assert.match(prompt,/Paul Graham/);
 assert.ok(!run.steps.some(s=>s.tool==='paid_answer'));
 // The prompt names both sources and when each fits.
 assert.match(prompt,/Pay has two sources\. paid_answer gives the rate the Remuneration Tribunal sets/);
 assert.match(prompt,/annual_reports gives the total remuneration each body reported for a reporting year/);
 assert.doesNotMatch(prompt,/For departmental secretaries use annual_reports/);
});

test('set-rate wording versus reported wording',async()=>{
 const set=['What is the Secretary of the Department of Finance paid?','How much are Principal Executive Offices paid?','Compare the Treasury Secretary\'s pay with the Prime Minister\'s'];
 for(const q of set)assert.ok(await api.routedPayAnswer({question:q},{asset,origin:'https://opax.com.au'}),q);
 const reported=['What was the Secretary of the Department of Finance paid in 2023-24?','What is the Ombudsman\'s total remuneration?','Which agency head was actually paid the most according to annual reports?'];
 for(const q of reported)assert.equal(await api.routedPayAnswer({question:q},{asset,origin:'https://opax.com.au'}),null,q);
 // A secretaries-only ranking is not given an agency-head figure that may not be a secretary.
 const secretaries=await api.routedPayAnswer({question:'Top 10 highest paid departmental secretaries'},{asset,origin:'https://opax.com.au'});
 assert.doesNotMatch(secretaries.answer,/annual reports can differ/);
});

test('named ministerial portfolios use the holder’s highest-paid recorded office',async()=>{
 for(const [question,name,post,pct,amount] of [
  ['How much is the Defence Minister paid?','Richard Marles','Deputy Prime Minister','105%','$490,503'],
  ['What is the Minister for Defence salary?','Richard Marles','Deputy Prime Minister','105%','$490,503'],
  ['How much is the Foreign Affairs Minister paid?','Penny Wong','Leader of the Government in the Senate','87.5%','$448,631'],
  ['How much is the Minister for Finance paid?','Katy Gallagher','Manager of Government Business in the Senate','75%','$418,722'],
  ['How much is the Minister for the Environment and Water paid?','Murray Watt','Cabinet','72.5%','$412,741'],
  ['How much is the Assistant Minister for Defence paid?','Peter Khalil','Assistant Minister','25%','$299,088'],
 ]){
  const p=await api.routedPayAnswer({question},{asset,origin:'https://opax.com.au'})
  assert.ok(p,question)
  const lead=p.answer.split('\n\n')[0]
  for(const term of [name,post,pct,amount])assert.ok(lead.includes(term),lead)
  assert.ok(p.sources.some(s=>/handbook\.aph\.gov\.au/.test(s.url)),question)
  assert.ok(p.sources.some(s=>/remtribunal/.test(s.url)),question)
  bounds(p)
 }
 assert.equal(await api.routedPayAnswer({question:'How much is the Minister for Unrecorded Affairs paid?'},{asset}),null)
 assert.equal(await api.routedPayAnswer({question:'How much is the unrecorded affairs minister paid?'},{asset}),null)
 assert.equal(await api.routedPayAnswer({question:'How much is the Shadow Defence Minister paid?'},{asset}),null)
});
