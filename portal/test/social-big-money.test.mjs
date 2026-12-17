import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const built = await build({stdin:{contents:"export * from './src/daily-post';export {publicationCopy} from './src/social-publication'",
  resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node'});
const {composeDailyPost,publicationCopy,xLength}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const read=path=>JSON.parse(readFileSync(new URL('../public'+path,import.meta.url)));
const funds=read('/social/donations.json');
const contracts=read('/social/contracts.json');
const source=(excluded=[],assets={})=>({
  recent:async()=>excluded,personTopics:async()=>[],asset:async path=>({
    '/social/contracts.json':contracts,'/social/donations.json':funds,...assets
  })[path]??null,
});

test('Friday with the monthly ranking already posted uses the largest recent reviewed contract',async()=>{
  const latest=read('/social/grants-largest.json');
  const post=await composeDailyPost('2026-12-18',source(['largest:'+latest.latest],{'/social/grants-largest.json':latest}));
  assert.equal(post.subject,'contract:tas:14893');
  assert.equal(post.slides[0].feature.recipient,'VOS Construction and Joinery Pty Ltd');
  assert.equal(post.slides[1].value,'2');
  assert.ok(post.text.includes('$71,278,548'));
  assert.match(post.text,/23 Nov 2026/);assert.match(post.caption,/Payments may differ/);
  assert.ok(!/\bpaid\b/i.test(post.caption));
  assert.equal(new URL(publicationCopy(post,'bluesky').image).searchParams.get('record'),'tas:14893');
  assert.equal(new URL(post.url).searchParams.get('record'),'tas:14893');
  const other=await composeDailyPost('2026-12-18',source([post.subject]),'contract');
  assert.equal(other.subject,'contract:tas:14909');
  assert.ok(other.caption.includes('$64,045,206.50'));
  assert.equal(await composeDailyPost('2026-12-28',source(),'contract'),null);
  assert.equal(await composeDailyPost('2026-11-22',source(),'contract'),null);
});

test('donations use exact recipients and dated gift amounts once per donor profile',async()=>{
  const used=[];
  for(let i=0;i<funds.donations.length;i++){
    const post=await composeDailyPost('2026-12-19',source(used));
    assert.equal(post.kind,'donation');
    if(!i) {
      assert.match(post.text,/Fox Group Holdings Pty Ltd donated \$500,000 to Australian Labor Party \(ALP\) and \$500,000 to Liberal Party of Australia/);
      assert.equal(post.slides[0].feature.amount,'$1,000,000');
    }
    const donor=funds.donations.find(d=>d.url===post.url);
    assert.ok(donor);assert.match(post.text,/2024–25/);
    assert.equal(post.slides[1].events.length,donor.gifts.length);
    for (const gift of donor.gifts) assert.ok(post.caption.includes(gift.recipient));
    assert.ok(post.caption.includes(funds.sourceUrl));
    assert.ok(xLength(publicationCopy(post,'x').text)<=280);
    assert.ok(!used.includes(post.subject));
    used.push(post.subject);
  }
  assert.equal(await composeDailyPost('2026-12-19',source(used)),null);
  assert.equal(await composeDailyPost('2027-02-02',source(),'donation'),null);
});

test('an unknown value basis, repeated donation row or mismatched donor page cannot be featured',async()=>{
  const bad=structuredClone(funds);
  bad.donations=[bad.donations[0]];
  const [first,second]=bad.donations[0].gifts;
  second.receiptRow=first.receiptRow;
  const src=source([],{'/social/donations.json':bad,'/social/contracts.json':{...contracts,awards:contracts.awards.map(a=>({...a,value_basis:'Unknown'}))}});
  assert.equal(await composeDailyPost('2026-12-18',src,'contract'),null);
  assert.equal(await composeDailyPost('2026-12-19',src,'donation'),null);
  bad.donations[0].gifts=[first];
  bad.donations[0].url='https://opax.com.au/subject/donor/Somebody';
  assert.equal(await composeDailyPost('2026-12-19',src,'donation'),null);
});
