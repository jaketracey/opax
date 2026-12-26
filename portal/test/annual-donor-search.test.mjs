import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {annualCompanyRecords} from '../../scripts/build_search_catalog.mjs';
import {searchCatalog} from '../src/catalog-search.ts';

const label = 'Sample Company Pty Ltd';
const href = '/subject/donor/' + encodeURIComponent(label);
const example = {label, id:'donor:sample company', kind:'donor', by_type:{donation_received:80,other_receipt:20}, count:2,
  by_type_year:{'2024-25':{donation_received:[80,1],other_receipt:[20,1]}}, firstYear:2024, lastYear:2024};
const annual = (name=label, path=href) => [{donors:[{name,href:path}]}];

test('annual search adds one existing corporate page with its receipt scope, without aliases or personal identifiers',()=>{
  const [r,...others] = annualCompanyRecords([...annual(),...annual()],[{...example,aliases:['private'],lookup_names:['alias'],abn:'12345678901'}]);
  assert.equal(others.length,0);
  assert.deepEqual(annualCompanyRecords(annual(),[example],[href]),[]);
  assert.equal(annualCompanyRecords(annual(),[example,{...example,id:'another-id'}]).length,1);
  assert.equal(r.title,label);
  assert.equal(r.href,href);
  assert.match(r.snippet,/\$100\.00 in disclosed political receipts/);
  assert.doesNotMatch(JSON.stringify(r),/private|alias"|12345678901/);
  assert.equal(r.extra.aliases.trim(),'');
  assert.equal(r.extra.state,'federal');
});

test('do not infer links, match a partial name, resolve trustees as donors or expose private records',()=>{
  for(const patch of [{kind:'party'},{id:'person:1'},{entity_kind:'individual'},{abr:{etype:'IND'}},{by_type:{other_receipt:50}},{label:'Sample'}])
    assert.deepEqual(annualCompanyRecords(annual(),[{...example,...patch}]),[]);
  for(const name of ['Sample Person','Estate c/o Sample Company Pty Ltd','Dr Name trading as Sample Company Pty Ltd','Name ATF Sample Company Ltd']){
    assert.deepEqual(annualCompanyRecords(annual(name,'/subject/donor/'+encodeURIComponent(name)),[{...example,label:name}]),[]);
  }
  for (const path of [null,'/subject/donor/Other','https://example.test/'])
    assert.deepEqual(annualCompanyRecords(annual(label,path),[example]),[]);
});

test('the federal donor filter reaches the same company pages as the annual donations table',async()=>{
  const assets={fetch:async request=>new Response(await readFile(new URL('../public'+new URL(request.url).pathname,import.meta.url)))};
  for (const q of ['Fox Group Holdings Pty Ltd','Coinbase Australia Pty Ltd','Edgecliff Central Pty Ltd','Gowing Bros Ltd']) {
    const result=await searchCatalog(new URL('https://opax.com.au/api/search-all?'+new URLSearchParams({q,kind:'donor',state:'federal'})),assets);
    assert.equal(result.results.filter(r=>r.href==='/subject/donor/'+encodeURIComponent(q)).length,1,q);
  }
});
