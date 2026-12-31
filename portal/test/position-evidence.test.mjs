import {speechPresentation, joinMixedSpeakers} from '../src/mixed-speakers.ts';
const runInNewContext = (code, context = {}, options) => { context.speechPresentation ??= speechPresentation; context.joinMixedSpeakers ??= joinMixedSpeakers; return baseVM(code, context, options); };
import {saEvidenceRecord,saEvidenceText} from './sa-evidence-harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {runInNewContext as baseVM} from 'node:vm';
import ts from 'typescript';
const bundle=await build({entryPoints:[new URL('../src/position-evidence.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node'});
const helpers=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const {firstSpeechTurn,positionEvidence,positionProposalQuote,normalizePositionDraft}=helpers;
// The real records answer (research-response.ts), as index.ts calls it.
const responseBundle=await build({stdin:{contents:"export {foundRecordsAnswer} from './src/research-response'",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'browser',external:['node:*']});
const {foundRecordsAnswer}=await import('data:text/javascript;base64,'+Buffer.from(responseBundle.outputFiles[0].text).toString('base64'));
const proposal='I proposed a five-year GST moratorium on essential building materials for homes up to $1 million to improve housing affordability.';
const other='Housing affordability is an investor problem, and my home state is Western Australia.';

test('a separately printed interjection or chamber note followed by a byline ends the opening turn',()=>{
 for(const [note,byline] of [
  ['A member interjected.','Adam PULFORD:'],['Members interjecting.','Richard WELCH:'],
  ['A member : You again.','Wayne FARNHAM:'],
  ['The Clerk declared the member for Hawthorn duly elected as Speaker. John Pesutto conducted to the chair by proposer and seconder.','The SPEAKER (11:33):'],
 ]) {
  assert.equal(firstSpeechTurn([proposal,note,byline,other].join('\n\n')),proposal);
  for (const sameTurn of [[proposal,note,byline,other].join(' '), [proposal,note,other].join('\n\n')])
   assert.equal(firstSpeechTurn(sameTurn),sameTurn);
 }
});

test('the first speaker cannot inherit policy claims after a recorded time boundary',()=>{
 for(const boundary of ['\n\n1:08 pm\n\n','\n\n13.08 pm\n\n','(Time expired)\n\n']){
  const text=proposal+boundary+other;
  assert.equal(firstSpeechTurn(text),proposal);assert.ok(positionEvidence(text,'housing affordability').includes('five-year'));assert.ok(!positionEvidence(text,'housing affordability').includes('investor'));
 }
});
test('a leading timestamp is allowed but a following turn is excluded',()=>{
 assert.equal(firstSpeechTurn('2:27 pm\r\n\r\n'+proposal+'\r\n\r\n2:28 pm\r\n\r\n'+other),proposal);
 assert.equal(firstSpeechTurn(proposal+' We met at 1:08 pm to discuss it.'),proposal+' We met at 1:08 pm to discuss it.');
});
test('ministerial replies and named interventions are not treated as the first person speaking',()=>{
 for(const boundary of ['\n\nI thank Senator Hanson for her question. ','\n\nSenator Example: ','\n\nThe PRESIDENT: ','\n\nSenator Hanson, I will remind you of your language. '])assert.equal(firstSpeechTurn(proposal+boundary+other),proposal);
});
test('a minister reply starting Thank you cannot become the questioner’s recorded position',()=>{
 const question='My question is to the minister. Is the government aware of illegal advertisements from online casinos?';
 for(const reply of ['Thank you,Senator Pocock.','Thank you, Senator Pocock.','Thank you, the member for Clark.']) {
  const combined=question+'\n\n'+reply+' We propose a total gambling advertising ban.';
  assert.equal(firstSpeechTurn(combined),question);
  assert.doesNotMatch(positionEvidence(combined,'gambling advertising'),/We propose|total gambling/);
 }
 const sameTurn='Thank you, Senator Example. I support gambling advertising reform.\n\nThis reform concerns advertising.';
 assert.equal(firstSpeechTurn(sameTurn),sameTurn,'initial address is not a later turn');
 assert.equal(firstSpeechTurn(proposal+' I said thank you, Senator Example, for the meeting.'),proposal+' I said thank you, Senator Example, for the meeting.','inline address is not a boundary');
});
test('later topic matches cannot make an unrelated first turn look relevant',()=>{
 assert.equal(positionEvidence('I spoke about banking laws and audit standards.\n\n1:08 pm\n\n'+other,'housing affordability'),'');
 assert.equal(positionEvidence(proposal,'quantum zoning on Mars'),'');
 assert.equal(positionEvidence('x'.repeat(500001),'housing'),'');
});
test('bounded evidence preserves complete small proposals and never borrows a stronger later match',()=>{
 assert.equal(positionEvidence(proposal,'housing affordability'),proposal);
 const text=('A detailed statement about agriculture and taxation. '.repeat(180))+proposal+'\n\n1:08 pm\n\n'+other;
 const excerpt=positionEvidence(text,'housing affordability');assert.ok(excerpt.includes('five-year'));assert.ok(excerpt.length<5620);assert.ok(!excerpt.includes('Western Australia'));
});
test('a long preamble cannot hide the proposed rules and eligibility limits',()=>{
 const preamble='Housing affordability needs careful debate and public consideration. '.repeat(110);
 const rules='This bill will require affordable housing on surplus public land. My proposed law defines affordable rent as a maximum of 75% of market rent or 30% of household income, if that is lower. Rules survive resale.';
 const excerpt=positionEvidence(preamble+rules+'\n\n1:08 pm\n\n'+other,'housing affordability');
 assert.match(excerpt,/75% of market rent or 30%/);assert.match(excerpt,/if that is lower/);assert.ok(!excerpt.includes('Western Australia'));assert.ok(excerpt.length<5620);
});
test('quote normalisation repairs only source spacing and one missing outer brace',()=>{
 const snippet='One Nationtoday announces a five-year moratorium onGSTbeing charged. 🏠 It applies to homes.';
 const answer=JSON.stringify({points:[{citations:[{id:'s1',quote:'One Nation today announces a five-year moratorium on GST being charged.'},{id:'s1',quote:'🏠 It applies to homes.'}]}]}).slice(0,-1);
 const out=JSON.parse(normalizePositionDraft(answer,[{id:'s1',snippet}]));
 assert.equal(out.points[0].citations[0].quote,snippet.split(' 🏠')[0]);assert.equal(out.points[0].citations[1].quote,'🏠 It applies to homes.');
});
test('normalisation never repairs fabricated words, numbers, IDs or inner syntax',()=>{
 const citations=[{id:'s1',quote:proposal.replace('five-year','ten-year')},{id:'unknown',quote:proposal},{id:'s1',quote:'A made-up policy with $5 million.'}];
 assert.deepEqual(JSON.parse(normalizePositionDraft(JSON.stringify({points:[{citations}]}),[{id:'s1',snippet:proposal}])).points[0].citations,citations);
 assert.equal(normalizePositionDraft('{"points":[{"broken":]',[]),'{"points":[{"broken":]');
});

const source=await readFile(new URL('../src/index.ts',import.meta.url),'utf8');
const start=source.indexOf('async function documentedPositionAnswer('),end=source.indexOf('/** A failed summary',start);
const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function harness({rows,texts={},recover=true,unavailable=false,reasoned}={}){
 let query,generated,generationBody,reads=0,reasonedOptions,reasonedBody;
 // The reasoned fallback's dependencies are only present when a test supplies
 // `reasoned` (what the ordinary prompt would answer); without them the
 // fallback fails closed and the evidence gap follows.
 const reasoning=reasoned?{AbortSignal,ASK_SYNC_TIMEOUT_MS:1000,isRefusal:a=>/does not discuss it/.test(a.answer||''),hasUnsupportedQuotes:()=>false,
  buildAskBody:(input,records,options)=>{reasonedOptions=options;return {query:input.question,prompt:{system:'ordinary'}};},
  kbFetch:async(env,path,{body})=>{reasonedBody=body;return Response.json(reasoned);},
  askPayload:(answer,records,scope)=>({answer:answer.answer,citations:answer.citations||{},sources:[],scope}),
  looseAnswer:p=>p,withoutSaLabel:p=>p,isEvidenceGap:a=>/does not establish/.test(a)}:{};
 const fn=runInNewContext(code+';documentedPositionAnswer',{saEvidenceRecord,saEvidenceText,...helpers,...reasoning,scopeSpeakerBody:async()=>{},loadPeople:async()=>({byFold:new Map()}),URL,Request,canonicalSpeaker:s=>s,EVIDENCE_GAP_ANSWER:'This selection does not establish their position on that topic.',
  searchWindow:async(e,args)=>{query=args;return rows===null?null:{results:rows||[{slug:'speech-1',speaker:'Example MP',title:'Example MP — 2025-02-11',date:'2025-02-11',kind:'speech',resource:'rid'}]};},
  apiResource:async(r,u,slug)=>{reads++;return unavailable?Response.json({error:'down'},{status:503}):Response.json(texts[slug]||{speaker:'Example MP',text:proposal+'\n\n1:08 pm\n\n'+other});},
  quotedPositionAnswer:()=>null, foundRecordsAnswer, recoverPositionAnswer:async(payload,body)=>{generated=payload;generationBody=body;return recover==='uncited'?{...payload,answer:'Their own summary, uncited.',citations:{},answer_status:'uncited'}:recover?{...payload,answer:'Verified proposal',answer_status:undefined}:null;},
 });
 return {run:(question='What rent limit did he propose?')=>fn({question,speaker:'Example MP',kind:'speech',from:'2025',to:'2026',chamber:'senate',topic:'housing'},{query:'housing affordability'},{},{}),get query(){return query},get generated(){return generated},get generationBody(){return generationBody},get reads(){return reads},get reasonedOptions(){return reasonedOptions},get reasonedBody(){return reasonedBody}};
}
test('a failed summary gets one reasoned answer before the gap; an uncited one stands, marked uncited',async()=>{
 // The strict path could not verify a summary: the ordinary prompt answers, cited, and that stands.
 const h=harness({recover:false,reasoned:{answer:'Taken together, the record suggests a cap.',citations:{'rid/t/transcript/0-10':[[0,1]]}}});
 const out=await h.run('surely you could cast him as anti-renter?');
 assert.equal(out.answer_status,'reasoned');assert.equal(out.answer,'Taken together, the record suggests a cap.');assert.equal(out.scope.speaker,'Example MP');
 assert.equal(h.reasonedOptions?.reasoned,true);assert.equal(h.reasonedBody.prompt.system,'ordinary');assert.equal(h.reasonedBody.generative_model,'openai-compatible');
 // An uncited reasoned answer stands, marked uncited.
 const uncited=await harness({recover:false,reasoned:{answer:'Unsupported claims.',citations:{}}}).run();assert.equal(uncited.answer_status,'uncited');assert.equal(uncited.answer,'Unsupported claims.');
 // Minimum checks: an unattributed causal claim is no longer a hard line; it stands, uncited.
 const causal=await harness({recover:false,reasoned:{answer:'Donations influenced the vote.',citations:{}}}).run();assert.equal(causal.answer_status,'uncited');assert.equal(causal.answer,'Donations influenced the vote.');
 // After a refusal the speeches that were read answer in their own words; the gap is left for when none was read.
 const refused=await harness({recover:false,reasoned:{answer:'The record retrieved for this question does not discuss it.',citations:{'rid':[[0,1]]}}}).run();
 assert.ok(refused.answer.includes(proposal.slice(0,40)),refused.answer);assert.ok(Object.keys(refused.citations).length>0);assert.notEqual(refused.answer_status,'evidence_gap');assert.equal(refused.fallback,'record_summary');
 // A verified summary never reaches the fallback.
 const verified=harness({recover:true,reasoned:{answer:'Never used.',citations:{'rid':[[0,1]]}}});assert.equal((await verified.run()).answer,'Verified proposal');assert.equal(verified.reasonedBody,undefined);
 // The model's own summary, uncited, comes before a second model call, the excerpts and the gap.
 const own=harness({recover:'uncited',reasoned:{answer:'Never used.',citations:{'rid':[[0,1]]}}}),ownOut=await own.run();assert.equal(ownOut.answer_status,'uncited');assert.equal(ownOut.answer,'Their own summary, uncited.');assert.equal(own.reasonedBody,undefined);
});
test('position retrieval honors filters and passes only original first-turn text to generation',async()=>{
 const h=harness();await h.run();assert.equal(h.query.topK,20);assert.equal(h.query.url.searchParams.get('speaker'),'Example MP');assert.equal(h.query.url.searchParams.get('from'),'2025');assert.equal(h.query.url.searchParams.get('chamber'),'senate');assert.equal(h.query.url.searchParams.get('topic'),'housing');
 assert.equal(h.generated.sources[0].snippet,proposal);assert.equal(h.generated.sources[0].href,'/doc/speech-1');assert.equal(h.generated.scope.speaker,'Example MP');assert.equal(h.generationBody.position_question,'What rent limit did he propose?');
});
test('wrong people and generated records never enter source reads or generation',async()=>{
 const rows=[{slug:'speech-1',speaker:'Another MP'},{slug:'da-summary-1',speaker:'Example MP'}];const h=harness({rows});const out=await h.run();assert.equal(h.reads,0);assert.equal(h.generated,undefined);assert.equal(out.answer_status,'evidence_gap');
 const mismatched=harness({texts:{'speech-1':{speaker:'Another MP',text:proposal}}});assert.equal((await mismatched.run()).answer_status,'evidence_gap');assert.equal(mismatched.generated,undefined);
});
test('source and generation failures cannot replay unverified retrieval snippets',async()=>{
 await assert.rejects(harness({unavailable:true}).run(),/Original speeches unavailable/);
 await assert.rejects(harness({rows:null}).run(),/Speech retrieval failed/);
 // A failed summary with no reasoned answer is answered from the original speeches that were read (4 Dec 2026), never
 // from retrieval snippets: the sources are the speaker's own first turns. The gap is left for when none was read.
 const h=harness({recover:false});const out=await h.run();assert.equal(out.fallback,'record_summary');assert.notEqual(out.answer_status,'evidence_gap');assert.equal(out.sources[0].snippet,proposal);assert.equal(h.generated.sources[0].snippet,proposal);
 const none=harness({recover:false,texts:{'speech-1':{speaker:'Example MP',text:'Procedural remarks only.'}}});const gap=await none.run();assert.equal(gap.answer_status,'evidence_gap');assert.equal(gap.sources.length,0);
});
test('position source reads are bounded to twelve original documents',async()=>{
 const rows=Array.from({length:20},(_,i)=>({slug:'speech-'+i,speaker:'Example MP',kind:'speech'}));const h=harness({rows});await h.run();assert.equal(h.reads,12);
});

test('fallback selects a concrete proposal, never a procedural or irrelevant passage',()=>{
 const gst='One Nationtoday announces a policy for a five-year moratorium onGSTbeing charged on essential building materials for homes up to the value of $1 million.';
 assert.equal(positionProposalQuote('I move the motion. '+gst,'housing affordability'),gst);
 assert.equal(positionProposalQuote('I proposed an inquiry into the NDIS and its administration.','housing affordability'),'');
 assert.equal(positionProposalQuote('I move that the Senate take note of housing questions.','housing affordability'),'');
 assert.equal(positionProposalQuote('I spoke about agriculture.\n\n1:08 pm\n\n'+gst,'housing affordability'),'');
});

test('a motion to suspend standing orders is procedure, not a quoted position',()=>{
 const motion='Pursuant to contingent notice, I move: That so much of the standing orders be suspended as would prevent me moving a motion relating to the Royal Commission into Defence and Veteran Suicide to be moved immediately and determined without amendment.';
 assert.equal(positionProposalQuote(motion,'veterans'),'');
 const amendment='My amendment attempts to level the playing field for veterans by allowing legal representation before the Veterans\' Review Board.';
 assert.equal(positionProposalQuote(motion+' '+amendment,'veterans'),amendment);
});
test('an explicit policy cap keeps its immediate capacity qualification',()=>{
 const policy="One Nation's policy is to cap immigration at approximately 130,000 per year, numbers we can actually accommodate.";
 const condition='When we can, then we can look at increasing those numbers over a period of time.';
 assert.equal(positionProposalQuote(policy+' '+condition+' We have no problem with immigration.','immigration cap'),policy+' '+condition);
 assert.equal(positionProposalQuote('A long procedural speech about migration.','immigration'),'');
 assert.equal(positionProposalQuote(policy+' '+condition,'housing affordability'),'');
});

test('proposal duration excludes policy age and costing horizons',()=>{
 for(const text of ['I proposed retaining a five-year-old housing policy to improve housing affordability.','I proposed a four-year-old housing scheme for housing affordability.','I proposed a four-year costing policy to improve housing affordability.','I proposed a housing plan costing $1.4 billion over four years.'])assert.equal(positionProposalQuote(text,'housing affordability','How long would it last?'),'');
 assert.equal(positionProposalQuote(proposal,'housing affordability','How long would it last?'),proposal);
});

test('eligibility without verified criteria preserves scope and falls through to generation',async()=>{
 // Minimum checks: no "couldn't verify who would qualify" decline; the summary path answers.
 const h=harness();const out=await h.run('Who would be eligible?');
 assert.equal(h.generated.scope.speaker,'Example MP');assert.equal(h.generationBody.position_question,'Who would be eligible?');assert.equal(out.answer,'Verified proposal');assert.equal(out.scope.speaker,'Example MP');assert.doesNotMatch(out.answer,/couldn’t verify who would qualify/);
});
