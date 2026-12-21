import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {renderPersonAnswer} from '../src/seo-content.ts';
import {moneyScope} from '../public/money-scope.js';
import {partyMoneyBucketFiles,profileMoneyNodes} from '../../scripts/build_growth_modules.mjs';

const graphs=['/graph/money-receipts.json','/graph/money.qld.json','/graph/money.vic.json'];
const published=Object.fromEntries(graphs.map(path=>[path,JSON.parse(readFileSync(new URL('../public'+path,import.meta.url),'utf8'))]));
// JSON round trip: the Worker reads the buckets as the build wrote them.
const buckets=Object.fromEntries(graphs.flatMap(path=>partyMoneyBucketFiles(path,published[path]).map(([file,data])=>[file,JSON.parse(JSON.stringify(data))])));
const partyOf=path=>published[path].nodes.find(n=>n.kind==='party').label;

test('compact profiles retain party figures, their scope and exact ministerial diary links',()=>{
 const full=published['/graph/money-receipts.json'];
 const access=JSON.parse(readFileSync(new URL('../public/access.json',import.meta.url),'utf8'));
 const json=JSON.stringify(profileMoneyNodes(full,access));
 assert.ok(Buffer.byteLength(json)<50000);
 const small=JSON.parse(json);
 assert.equal(small.meta.diaryGenerated,access.meta.generated);
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const code=['normName','personSlug','findMoneyNode','partyLatestYear','personPartyFigure'].map(name=>{
  const start=app.indexOf('function '+name+'(');
  return app.slice(start,app.indexOf('\n}',start)+2);
 }).join('\n');
 const {findMoneyNode,personPartyFigure,personSlug,normName}=runInNewContext(code+';({findMoneyNode,personPartyFigure,personSlug,normName})',{moneyScope,moneyData:full});
 const names=full.nodes.filter(n=>n.kind==='party').flatMap(n=>[n.label,personSlug(n.label),...n.aliases || [],...n.lookup_names || []]);
 for(const name of [...names,'Independent','No Such Party']){
  const expected=findMoneyNode('party',name), actual=findMoneyNode('party',name,small);
  assert.equal(actual?.label,expected?.label,name);
  assert.deepEqual(personPartyFigure(actual,small.meta),personPartyFigure(expected,full.meta),name);
 }
 // The diary rejects alias-only matches, even when a donor page accepts them.
 const first=new Map();
 for(const n of full.nodes)if(n.kind==='donor'&&!first.has(normName(n.label)))first.set(normName(n.label),n.label);
 const organisations=new Set(Object.values(access.ministers).flatMap(m=>(m.by_org || []).map(([org])=>org)));
 assert.ok(organisations.size>0);
 for(const org of organisations){
  assert.equal(findMoneyNode('donor',org,small)?.label,first.get(normName(org)),org);
 }
});

test('a profile reads its party\'s receipt rows from the buckets and renders what the graphs give',async()=>{
 const parties=[...new Set([partyOf('/graph/money-receipts.json'),partyOf('/graph/money.qld.json'),partyOf('/graph/money.vic.json'),'Greens','LNP','  one   NATION ','No Such Party'])];
 for(const party of parties){
  const person={pid:'x1',name:'Fixture Member',party,party_now:party,current:true,states:[],chambers:['senate'],speech_scope:true};
  const render=async withBuckets=>{
   const reads=[];
   const read=async path=>{reads.push(path);if(published[path])return published[path];if(withBuckets&&buckets[path])return buckets[path];throw Error('No fixture')};
   return {html:(await renderPersonAnswer(person,read,new Map(),undefined,undefined,{})).html,reads};
  };
  const split=await render(true),whole=await render(false);
  assert.equal(split.html,whole.html,party);
  assert.ok(!split.reads.some(path=>graphs.includes(path)),party);
  if(party!=='No Such Party')assert.match(split.html,/disclosed receipts/,party);
 }
});
