import {victorianSpeechSource} from '../public/next-steps.js';
import {speechPresentation, joinMixedSpeakers} from '../src/mixed-speakers.ts';
import {beforeChamberDecision, reviewedVicProof} from '../src/vic-hansard-sources.ts';
import {reviewedProof} from '../src/hansard-proof.ts';
import {pressHeadlineAndText, pressTitle} from '../src/press-title.ts';
const runInNewContext = (code, context = {}, options) => { context.speechPresentation ??= speechPresentation; context.joinMixedSpeakers ??= joinMixedSpeakers; context.pressHeadlineAndText ??= pressHeadlineAndText; context.pressTitle ??= pressTitle; return baseVM(code, context, options); };
import * as passageText from '../src/passage-text.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext as baseVM} from 'node:vm';
import ts from 'typescript';
import { isWitness, belongsToScope } from '../public/speech-attribution.js';

const source=ts.createSourceFile('index.ts',readFileSync(new URL('../src/index.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
const slugDeclarations=source.statements.filter(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>/^(?:SLUG_RE|BILL_TEXT_SLUG_RE|PRESS_SLUG_RE|RESEARCH_SLUG_RE|DIVISION_SLUG_RE|isPublicSlug)$/.test(d.name.getText(source)))).map(n=>n.getText(source)).join('\n');
const isPublicSlug=runInNewContext(ts.transpile(slugDeclarations)+'; isPublicSlug');
const handler=source.statements.filter(n=>ts.isFunctionDeclaration(n)&&/^(?:shortTurn|apiResource)$/.test(n.name?.text??'')||ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(source)==='SHORT_TURN_WORDS')).map(n=>n.getText(source)).join('\n');
async function readSource(texts,slug='research-cpi-mlci-2026',overrides={}) {
  const record={title:'Source record',data:{texts},usermetadata:{classifications:[{labelset:'kind',label:'research_report'}]},...overrides};
  const api=runInNewContext(ts.transpile(handler)+'; apiResource',{
    ...passageText, Response, victorianSpeechSource, isPublicSlug, isWitness, belongsToScope, reviewedProof, reviewedVicProof, DIVISION_SLUG_RE:/^division-/,
    speakerAttribution: async (_env, speaker) => speaker === 'Stewart' ? {state:'qld',chamber:'qld_la'} : null,
    cacheRequest:()=>new Request('https://opax.test/cache'), cacheBypass:()=>true,
    kbFetch:async()=>Response.json(record), json:data=>Response.json(data),
    cacheStore:()=>{}, withCacheStatus:response=>response, RESOURCE_CACHE_TTL:3600,
  });
  const request=new Request('https://opax.test/api/resource/'+slug);
  return (await api(request,new URL(request.url),slug,{CACHE_EPOCH:'test'},{})).json();
}
const field=body=>({value:{body}});

test('Proof status follows a reviewed contribution, never the whole sitting', async () => {
  const {speeches} = JSON.parse(readFileSync(new URL('../public/social/speeches.json',import.meta.url),'utf8'));
  for (const {speaker,chamber,recent,earlier} of speeches) for (const {slug,date,excerpt} of [recent,earlier]) {
    const read = metadata => readSource({body:field('Speech')},slug,{
      origin:{collaborators:[speaker]}, extra:{metadata},
      usermetadata:{classifications:Object.entries({kind:'speech',state:'federal',chamber}).map(([labelset,label])=>({labelset,label}))},
    });
    const meta={date,gid:excerpt?.gid};
    const doc=await read(meta);
    assert.equal(doc.metadata.proof,excerpt?.proof ? true : undefined,slug);
    assert.equal((await read({...meta,gid:'other'})).metadata.proof,undefined);
    assert.equal((await read({...meta,proof:false})).metadata.proof,false);
    assert.equal(reviewedProof(slug,'Another speaker',chamber,meta), false);
  }
});

test('mixed resource/native envelope preserves participants without a personal identity',async()=>{
  const result=await readSource({body:field('Original mixed passage.')},'speech-125',{
    id:'a'.repeat(32),title:'Example MP — Questions without Notice — 2026-09-17',
    origin:{collaborators:['Example MP']},
    usermetadata:{classifications:[{labelset:'kind',label:'speech'},{labelset:'speaker_type',label:'multi_speaker'},{labelset:'party',label:'Labor'}]},
    extra:{metadata:{person_id:'123',electorate:'Example seat',date:'2026-09-17',legacy_speaker_raw:'Example MP',
      speaker_participants:[{name:'Example MP',person_id:'123',speaker_type:'member'},{name:'Another MP',person_id:'124',speaker_type:'member'}]}},
  });
  assert.equal(result.speaker,null);assert.equal(result.metadata.person_id,null);assert.equal(result.metadata.electorate,null);
  assert.equal(result.labels.party,undefined);assert.equal(result.speaker_display,'Several speakers');
  assert.equal(result.speaker_type,'multi_speaker');assert.equal(result.debate,'Questions without Notice');
  assert.deepEqual(result.participants,[{name:'Example MP',person_id:'123'},{name:'Another MP',person_id:'124'}]);
  assert.equal(result.text,'Original mixed passage.');
});

test('new corpus source pages show t-body text and keep machine summaries separate',async()=>{
  const result=await readSource({'t-body':field('Invitations are not awarded grants.'),'da-summary-t-body':field('Machine summary')});
  assert.equal(result.text,'Invitations are not awarded grants.');
  assert.equal(result.summary,'Machine summary');
  assert.equal(result.labels.kind,'research_report');
});

test('source pages share display cleanup without decoding literal entities twice',async()=>{
  const result=await readSource({body:field('whenMalcolm Turnbullwas prime minister.\n\n So Meat &#38; Livestock &amp;#38;')},'speech-1198151');
  assert.equal(result.text,'when Malcolm Turnbull was prime minister.\n\nSo Meat & Livestock &#38;');
});

test('source documents clear witness and other-house MP fields while preserving own parliamentary rows',async()=>{
 const record = (chamber,speaker_type,metadata={}) => ({
  origin:{collaborators:['Stewart']},
  usermetadata:{classifications:Object.entries({kind:'speech',state:chamber==='qld_la'?'qld':'federal',chamber,speaker_type,party:'Labor'}).map(([labelset,label])=>({labelset,label}))},
  extra:{metadata:{person_id:'11011',electorate:'Townsville',...metadata}},
 });
 for(const input of [record('qld_la','witness'),record('senate_committee','witness'),record('qld_la','member',{witness_name:'Stewart'}),record('representatives','member')]) {
  const result=await readSource({body:field('Original testimony.')},'speech-123',input);
  assert.equal(result.speaker_attribution,'unattributed');
  assert.equal(result.labels.party,undefined);
  assert.equal(result.metadata.person_id,null);
  assert.equal(result.metadata.electorate,null);
 }
 const own=await readSource({body:field('Own parliamentary speech.')},'speech-124',record('qld_la','member'));
 assert.equal(own.speaker_attribution,null);
 assert.equal(own.labels.party,'Labor');
 assert.equal(own.metadata.person_id,'11011');
});
test('existing speech body chunks retain numeric order',async()=>{
  const result=await readSource({'body-10':field(' Ten.'),'body-2':field(' Two.'),body:field('Original.'),'body-1':field(' One.')},'speech-1205768');
  assert.equal(result.text,'Original. One. Two. Ten.');
});
test('a migrated record shows its standard body once',async()=>{
  const result=await readSource({body:field('Current source.'),'t-body':field('Old source.')});
  assert.equal(result.text,'Current source.');
});
test('generated summaries are never substituted for missing source text',async()=>{
  const result=await readSource({'da-summary-t-body':field('Generated summary')});
  assert.equal(result.text,'');
});


test('verified venue note sources are readable while unrelated slugs stay closed',async()=>{
 for(const slug of ['grantconnect-award-ga580272','grantconnect-award-ga580272-v1','grant-site-evidence-mlci-invitation-067','grant-site-evidence-mlci-invitation-070','grant-site-evidence-ga566033']) {
  assert.equal(isPublicSlug(slug),true);
  const result=await readSource({'t-body':field('Derived venue evidence, not an award or payment.')},slug);
  assert.equal(result.text,'Derived venue evidence, not an award or payment.');
 }
 for(const slug of ['grant-site-evidence-admin','grant-site-evidence-mlci-invitation-067/secret','grant-site-evidence-mlci-invitation-67','../members','grant-site-evidence-gaNaN'])assert.equal(isPublicSlug(slug),false);
});


test('full bill text resources are readable without including generated summaries',async()=>{
 const slug='bill-text-au-federal-r7451-aspassed';
 assert.equal(isPublicSlug(slug),true);
 const result=await readSource({body:field('Section 1.\n\n'),'body-1':field('Schedule 1.\nFinal provision.'),'da-summary-t-body':field('Summary only.')},slug);
 assert.equal(result.text,'Section 1.\n\nSchedule 1.\nFinal provision.');
 for(const bad of ['bill-text-../secret','bill-text-au-federal-r7451/aspassed','bill-text-au-federal-'])assert.equal(isPublicSlug(bad),false);
});

test('/doc bill sources preserve indentation, tabs, entities and tag-like legislative text',async()=>{
 const body='\tSection 1\n    (a) if x <y and z> 3; &parameters\n\n\n';
 const result=await readSource({body:field(body)},'bill-text-au-federal-r7451-aspassed');
 assert.equal(result.text,body);
 const classified=await readSource({body:field(body)},'legal-123',{usermetadata:{classifications:[{labelset:'kind',label:'bill_text'}]}});
 assert.equal(classified.text,body);
});

test('Victorian speech carries the official wrapper and never borrows a proof by ID alone', async () => {
  const slug = 'speech-1640263';
  const labels = {kind:'speech', state:'vic', source:'vic_hansard', chamber:'vic_la'};
  const source_url = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-2145855009-37855#80X1';
  const read = metadata => readSource({body:field('Edited statement')}, slug, {
    origin:{collaborators:['Brad Battin']},
    usermetadata:{classifications:Object.entries(labels).map(([labelset,label])=>({labelset,label}))},
    extra:{metadata:{speech_id:1640263, date:'2026-12-23', ...metadata}},
  });
  const changed = await read({});
  assert.equal(changed.url,null);
  assert.equal(changed.metadata.proof,undefined);
  assert.equal(changed.metadata.source_url,undefined);
  const sourced = await read({source_url,proof:false});
  assert.equal(sourced.url,source_url);
  assert.equal(sourced.metadata.proof,false);
});

test('a Victorian proof link identifies the exact contribution and rejects a conflicting byline', async () => {
  const labels = {kind:'speech', state:'vic', source:'vic_hansard', chamber:'vic_la'};
  const meta = {speech_id:1640004, date:'2026-12-22', speaker_raw:'Ellen SANDELL'};
  // Opening turn only. Several further contributions in the same debate have the same byline.
  const text = 'I rise to make a contribution on the State Taxation Acts Amendment Bill 2026 on behalf of the Victorian opposition. ' +
    'This is an omnibus taxation bill that the new government had drafted just a few days ago. ' +
    'They provided a copy to the opposition late on Friday, after business hours.';
  const read = (metadata, body = text) => reviewedVicProof('speech-1640004', 'Ellen Sandell', labels, metadata, body);
  const result = await read(meta);
  assert.equal(result?.metadata.source_url, 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-2145855009-37772#100');
  assert.equal(result.metadata.proof, true);
  assert.equal(result.text, text);
  assert.equal(await read({...meta, speaker_raw:'Another member'}), null);
  assert.equal(await read({...meta, date:'2026-12-23'}), null);
  assert.equal(await read({...meta, proof:false}), null);
  assert.equal(await read(meta, text + ' Another turn.'), null);
});

test('an interrupted Victorian proof keeps both turns and the chamber note but drops the combined brief', async () => {
  const slug = 'speech-1640097';
  const labels = {kind:'speech', state:'vic', source:'vic_hansard', chamber:'vic_lc'};
  const meta = {speech_id:1640097, date:'2026-12-22', person_id:'vic_richard_welch', speaker_raw:'Richard Welch', word_count:103};
  const first = 'Thank you, Mr Batchelor, for that question. It’s a little bit like the previous question: you can’t do any reform in the state without catastrophic consequences, which means we should be frozen in time from 28 November and nothing should ever change. It’s also this very confused position you seem to have, that cybersecurity and back office staff are so intrinsically linked, because if they were, why did you make cyber programs lapse in your own budgets?';
  const parts = [first, 'Members interjecting.', 'Richard WELCH:', 'You cut them. I was actually wondering all week what version of the Labor Party would turn up this week, because –'];
  const read = (extra={}, changes={}, body=parts.join(' ')) =>
    readSource({body:field(body),'da-summary-t-body':field('Old combined brief.')}, slug, {
      origin:{collaborators:['Richard Welch']}, extra:{metadata:{...meta,...extra}},
      usermetadata:{classifications:Object.entries({...labels,...changes}).map(([labelset,label])=>({labelset,label}))},
    });
  const result = await read({}, {}, parts.join('\u00a0'));
  assert.equal(result.url,'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37397#1815');
  assert.equal(result.metadata.proof,true);
  assert.equal(result.metadata.word_count,103);
  assert.equal(result.text,parts.join('\n\n'));
  assert.deepEqual(result.metadata.hansard_continuation,{interruption:parts[1],byline:parts[2],source_url:result.url+'X1'});
  assert.equal(result.summary,null);
  for (const changed of [await read({person_id:'different'}), await read({}, {speaker_type:'multi_speaker'}),
      await read({speaker_raw:'Someone else'}), await read({}, {}, parts.join(' ')+' More.')]) {
    assert.equal(changed.metadata.hansard_continuation,undefined);
    assert.equal(changed.url,null);
  }
});

test('Victorian proof decisions with non-breaking spaces stay outside the member’s words', () => {
  const spoken = 'First paragraph.\n\nSecond\u00a0paragraph.';
  const decision = 'Amendment negatived; clause agreed to; clauses 3 to 13 agreed to.';
  // The Victorian proof for entry 37541#1796 uses NBSP in “clauses 3”.
  const published = decision.replace('clauses 3', 'clauses\u00a03');
  assert.equal(beforeChamberDecision(spoken + ' ' + published, decision), spoken);
  assert.equal(beforeChamberDecision(spoken + ' ' + decision.replace('clauses 3', 'clauses \n  3'), decision), spoken);
  assert.equal(beforeChamberDecision(spoken + '\n' + decision + '  ', decision), spoken);
  assert.equal(beforeChamberDecision(spoken + ' ' + published.replace('13', '14'), decision), null);
  assert.equal(beforeChamberDecision(spoken + ' ' + published + ' More.', decision), null);
});

test('Victorian proof notices stay separate even when the last sentence uses the same words', () => {
  const speech = 'Here is how the previous item was reported. Members applauded.';
  for (const notice of [
    'Council divided on amendment:',
    'Sitting suspended 12:59 pm until 2:01 pm.',
    'Members applauded.',
    'Business interrupted pursuant to resolution of Council of 21 December.',
  ]) {
    const published = notice.replaceAll(' ', '\u00a0');
    assert.equal(beforeChamberDecision(speech + '\n\n' + published, notice), speech);
    assert.equal(beforeChamberDecision(speech + ' ' + published + ' More text.', notice), null);
  }
});

test('internal enrichment budget data stays out of published record metadata', async () => {
  const doc = await readSource({body:field('Source text')}, 'speech-123', {
    extra:{metadata:{date:'2026-12-20', enrichment_budget:{internal:true}}},
    usermetadata:{classifications:[{labelset:'kind',label:'speech'}]},
  });
  assert.equal(doc.metadata.date,'2026-12-20');
  assert.equal('enrichment_budget' in doc.metadata,false);
});
