import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const href=runInNewContext(source.slice(source.indexOf('function recordTypeHref'),source.indexOf('function recordTypeLink'))+';recordTypeHref',{URLSearchParams});
test('result type links lead to dataset roots or typed search entry points',()=>{
 for(const [kind,path] of Object.entries({division:'/ask?view=search&kind=division',speech:'/ask?view=search&kind=speech',press_release:'/ask?view=search&kind=press_release',contract:'/money/contracts',receipt:'/money/receipts',grant:'/money/grants',agency:'/subject/agency',donor:'/subject/donor',bill:'/bills',interest:'/declared',report:'/ask?view=search&kind=report'})) assert.equal(href(kind),path);
});
test('document kind links keep the search in hand rather than opening an empty form',()=>{
 const f={speaker:'Example MP',party:'',state:'nsw',topic:'',from:'2003',to:'',kind:'all',scope:'all',mode:'keyword'};
 assert.equal(href('speech','housing affordability',f),'/ask?view=search&q=housing+affordability&speaker=Example+MP&state=nsw&from=2003&mode=keyword&kind=speech');
 assert.equal(href('division','housing',{mode:'hybrid'}),'/ask?view=search&q=housing&kind=division');
 assert.equal(href('bill','housing',f),'/bills');
 assert.equal(href('contract','perinatal',f,'/money/state-contracts?record=tas%3A14917'),'/money/state-contracts');
});

test('state filters label jurisdictions across the whole record, including the territories',()=>{
 const states=source.match(/const STATE_NAMES = .*?;/)[0];
 const chips=runInNewContext(states+source.slice(source.indexOf('function filterChipSpecs'),source.indexOf('function renderFilterChipsInto'))+';filterChipSpecs');
 for (const state of ['tas','wa','nt','act','sa','qld','vic','nsw']){
  const [chip]=chips({scope:'all',state});
  assert.equal(chip.k,'Jurisdiction');
  assert.equal(chip.v,state.toUpperCase());
 }
 assert.equal(chips({state:'qld'})[0].k,'Parliament');
});

test('division citations show the chamber and exact day, including open date ranges',()=>{
 const labels=source.match(/const DIR_CHAMBERS = \{[^}]+\};/)[0];
 const dates=source.slice(source.indexOf('const MONTHS ='),source.indexOf('// --- resource titles'));
 const chips=runInNewContext(labels+dates+source.slice(source.indexOf('function filterChipSpecs'),source.indexOf('function renderFilterChipsInto'))+';filterChipSpecs');
 const since='2026-11-19';
 const [house,day]=chips({chamber:'nsw_lc',since,until:since});
 assert.equal(house.v,'NSW Legislative Council');
 assert.equal(day.id,'years'); // the existing clear action resets both citation and slider
 assert.equal(day.k,'Date');
 assert.equal(day.v,'19 Nov 2026');
 assert.equal(chips({since})[0].k,'From');
 assert.equal(chips({until:since})[0].k,'Until');
 assert.equal(chips({since,until:'2026-11-20'})[0].v,'19 Nov 2026 to 20 Nov 2026');
 assert.equal(chips({from:'2011',to:'2018'})[0].v,'2011 to 2018');
});
