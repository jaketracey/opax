import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {spawnSync} from 'node:child_process';

const read = file => readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8');
const app = read('app.js');

test('route helpers wait for a consumer and share one load across concurrent consumers', async () => {
  const start = app.indexOf('function lazyReady(');
  assert.ok(start >= 0);
  const end = app.indexOf('\n}', start) + 2;
  const lazyReady = runInNewContext(app.slice(start, end) + ';lazyReady');
  let loads = 0, finish;
  const ready = lazyReady(() => { loads++; return new Promise(resolve => { finish = resolve; }); });
  await Promise.resolve();
  assert.equal(loads, 0, 'an unused helper must make no request');
  const consumers = Promise.all([ready, ready]);
  await Promise.resolve();
  assert.equal(loads, 1);
  finish('loaded');
  assert.deepEqual(await consumers, ['loaded', 'loaded']);
  assert.equal(await ready, 'loaded');
  assert.equal(loads, 1);
});

test('a failed route helper stays a rejected promise for all consumers', async () => {
  const start = app.indexOf('function lazyReady(');
  const end = app.indexOf('\n}', start) + 2;
  const lazyReady = runInNewContext(app.slice(start, end) + ';lazyReady');
  let loads = 0;
  const ready = lazyReady(() => { loads++; return Promise.reject(new Error('Offline fixture')); });
  await assert.rejects(Promise.resolve(ready), /Offline fixture/);
  await assert.rejects(Promise.resolve(ready), /Offline fixture/);
  assert.equal(loads, 1);
});

test('initialising the app makes no optional helper or historical-policy requests', () => {
  const start = app.indexOf('function lazyReady('), end = app.indexOf('\n}', start) + 2;
  const imports = [], requests = [];
  const initialisers = app.slice(app.indexOf('let voteTables;'), app.indexOf('const $ ='));
  runInNewContext(app.slice(start, end) + '\n' + initialisers.replace(/\bimport\(/g, 'load('), {
    load(path) { imports.push(path); return new Promise(() => {}); },
    fetch(path) { requests.push(path); return new Promise(() => {}); },
  });
  assert.ok(imports.length > 0, 'core helpers still start at boot');
  assert.ok(!imports.some(path => /\/(vote-tables|register-tables|growth-modules|ask-person|held-back-transcripts|sa-hansard)\.js/.test(path)));
  assert.deepEqual(requests, []);
});

test('the homepage does not fetch a donor identity index it never uses', () => {
  assert.doesNotMatch(read('home.js'), /loadDonorViewIndex|donorIndex|donor-views\.js/);
});

test('party and donor skeletons reserve their map before waiting for route helpers', async () => {
  const start = app.indexOf('\n  const body = $("subject-body");', app.indexOf('async function openSubject(')) + 1;
  const end = app.indexOf('\n  if (kind === "electorate") {', start);
  assert.ok(start >= 0 && end > start);
  for (const kind of ['donor','party','person']) {
    const events = [];
    const element = {classList:{toggle(){},add(){}},set innerHTML(value){events.push('skeleton');}};
    let release;
    const gate = new Promise(resolve => {release = resolve;});
    const pending = runInNewContext(`(async()=>{${app.slice(start,end)}})()`, {
      kind, name:'Fixture Entity', params:new URLSearchParams(), manageFocus:false,
      currentSubjectKey:'fixture',key:'fixture', growthModulesReady:gate,voteTablesReady:gate,nextStepsReady:gate,
      $:id=>id === 'subject-body' ? element : {classList:{add(){}}},
      subjectSkeleton:()=>'<fixture>',reserveSubjectMap:()=>events.push('map-space'),
      // A member's record is held back and the Worker's blocks are seated in the same frame (person-boot.test.mjs).
      typingIn:()=>null,settleGrid:()=>events.push('settle'),seatBootPerson:()=>events.push('seat'),subjectSegment:'fixture-entity',
    });
    assert.deepEqual(events,kind === 'person' ? ['skeleton','settle','seat'] : ['skeleton','map-space']);
    release();
    await pending;
  }
});

test('verified profile metadata starts before the speech read, and unknown scopes do not prefetch it', async () => {
  const start = app.indexOf('  // Static profile reads do not depend');
  const end = app.indexOf('  let speeches =', start);
  assert.ok(start >= 0 && end > start);
  for (const roster of [null, {name:'Fixture Member',party:'Fixture Party'}]) {
    const calls = [];
    const reads = runInNewContext(app.slice(start,end) + ';({earlyFits,earlyElectorate,earlyMoney})', {
      roster, name:'Fixture Member',
      loadFits:async()=>{calls.push('fits');return {};},
      loadProfileMoney:async()=>{calls.push('money');return {};},
      loadElectorateModule:async()=>{calls.push('electorate');return {loadIndex:async()=>({}),loadPeople:async()=>({people:[]}),findPerson:()=>null};},
    });
    assert.deepEqual(calls,roster ? ['fits','electorate','money'] : []);
    await Promise.all(Object.values(reads));
  }
});

test('profiles use the compact federal selection, reuse a warm graph and fall back on missing or invalid files', async () => {
  const start = app.indexOf('async function loadProfileMoney(');
  const end = app.indexOf('\n}',start)+2;
  const compact = {meta:{jurisdiction:'federal',uncapped:true},nodes:[{kind:'party',label:'Labor',by_type_year:{}}]};
  const full = {nodes:[],edges:[]};
  let file = compact;
  const reads = [];
  const context = {
    moneyDataPromise:null,
    donorHelpersReady:{loadMoneyGraph:async path => {
      reads.push(path);
      if (!file) throw Error('File missing');
      return file;
    }},
    loadMoneyData:async () => {reads.push('full');return full;},
  };
  const load = runInNewContext(app.slice(start,end)+';loadProfileMoney',context);
  assert.equal(await load(),compact);
  assert.deepEqual(reads,['/growth/party-money/money-receipts/nodes.json']);
  assert.equal(context.moneyDataPromise,null);
  for (file of [null, {...compact,nodes:[]}, {...compact,meta:{jurisdiction:'federal',uncapped:false}}]) {
    assert.equal(await load(),full);
  }
  context.moneyDataPromise = Promise.resolve(full);
  reads.length = 0;
  assert.equal(await load(),full);
  assert.deepEqual(reads,[]);
});

function tableEntry(pathname, {app = true, votes = false} = {}) {
  const source = read('register-tables-entry.js');
  const imports = [];
  let hydrated = 0;
  // Stub module IO while running the entry's real route and DOM decisions.
  runInNewContext(source.replace(/\bimport\(/g, 'load('), {
    location: {pathname},
    document: {querySelector: selector => selector === '[data-vote-table]' ? (votes ? {} : null) : (app ? {} : null)},
    async load(path) { imports.push(path.split('?')[0]); return {hydrateRegisterTables() { hydrated++; }}; },
  });
  return {imports, hydrated: () => hydrated};
}

test('table entry makes no import on unrelated app pages', () => {
  for (const pathname of ['/ask', '/money', '/connections']) {
    assert.deepEqual(tableEntry(pathname).imports, [], pathname);
  }
  assert.doesNotMatch(read('index.html'), /<script[^>]+src="\/vote-tables\.js/);
});

test('needed app tables start early and standalone tables retain hydration', async () => {
  assert.deepEqual(tableEntry('/bill/example').imports, ['./vote-tables.js']);
  const person = tableEntry('/subject/person/example');
  assert.deepEqual(person.imports.sort(), ['./register-tables.js', './vote-tables.js']);
  const hub = tableEntry('/sitting/example', {app: false, votes: true});
  assert.deepEqual(hub.imports, ['./vote-tables.js']);
  const register = tableEntry('/instruments', {app: false});
  await Promise.resolve();
  assert.deepEqual(register.imports, ['./register-tables.js']);
  assert.equal(register.hydrated(), 1);
  assert.equal(person.hydrated(), 0, 'the SPA renderer owns its table hydration');
});

test('the money renderer gives the map its already loaded graph', () => {
  assert.match(app, /mountMoneyMap\(root, data, \{/);
  assert.doesNotMatch(app, /mountMoneyMap\(root, cfg\.file, \{/);
});

test('live counts start only on the stats route, once, while scheduled retries still run', () => {
  assert.doesNotMatch(app, /^loadLiveStats\(\);/m);
  const start = app.indexOf('function loadLiveStats(');
  const end = app.indexOf('\n}', start) + 2;
  let requests = 0;
  const load = runInNewContext(app.slice(start, end) + ';loadLiveStats', {
    liveStatsStarted: false, aggregateApi() { requests++; return new Promise(() => {}); },
  });
  load(); load();
  assert.equal(requests, 1);
  load(1);
  assert.equal(requests, 2);
});

test('the audit rejects a production origin before loading any browser tooling', () => {
  const result = spawnSync(process.execPath, [new URL('../../scripts/audit_web_vitals.mjs', import.meta.url).pathname], {
    env: {...process.env, OPAX_PERF_BASE: 'https://opax.com.au'}, encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /production audits are forbidden/);
});

test('Lantern comparisons reject either non-loopback origin before loading browser tooling', () => {
  for (const key of ['OPAX_LANTERN_MAIN','OPAX_LANTERN_BRANCH']) {
    const result = spawnSync(process.execPath, [new URL('../../scripts/audit_web_vitals_lantern.mjs', import.meta.url).pathname], {
      env: {...process.env, [key]: 'https://opax.com.au'}, encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Lantern audits require loopback HTTP origins/);
  }
});

test('disclosure helpers load without building the identity index until a consumer needs it',async()=>{
  let indexes=0;
  const index=new Map([['fixture',{label:'Fixture Organisation'}]]);
  const start=app.indexOf('function lazyReady('),end=app.indexOf('const donorViewKey');
  const context={load:async()=>({loadDonorViewIndex:async()=>{indexes++;return index;}})};
  const state=runInNewContext(app.slice(start,end).replace(/\bimport\(/g,'load(')+';({helpers:donorHelpersReady,ready:donorViewReady})',context);
  await state.helpers;
  assert.equal(indexes,0,'an unrelated route must not build the donor index');
  const results=await Promise.all([state.ready,state.ready]);
  assert.equal(indexes,1);assert.equal(results[0],index);assert.equal(results[1],index);
});

test('a missing disclosure helper leaves plain organisation names available to the profile',async()=>{
  const start=app.indexOf('function lazyReady('),end=app.indexOf('const donorViewKey');
  const state=runInNewContext(app.slice(start,end).replace(/\bimport\(/g,'load(')+';({ready:donorViewReady,donorLabelHTML})',{
    load:async()=>{throw Error('Offline fixture');},esc:String,
  });
  assert.equal((await state.ready).size,0);
  assert.equal(state.donorLabelHTML({label:'Fixture Organisation'}),'Fixture Organisation');
});

test('receipt projection yields before publishing the same cached graph to view consumers',async()=>{
  let release;const gate=new Promise(resolve=>release=resolve),graph=Object.freeze({nodes:Object.freeze([]),edges:Object.freeze([])});
  let projections=0,yields=0,identityReady;
  const identity=new Promise(resolve=>identityReady=resolve);
  const start=app.indexOf('function loadMoneyData('),end=app.indexOf('\n}',start)+2;
  const context={moneyDataPromise:null,moneyData:null,moneyReceipts:null,moneyReceiptScope:'',moneyDonationReceipts:null,moneyDonationScope:'',donorViewReady:identity,yieldMainThread:()=>{yields++;return gate;},
    load:async path=>{
      if (/\/money-receipts\.js(?:\?|$)/.test(path)) return {donationGraph:data=>{assert.equal(data,graph);return {donationMeasure:true};}};
      assert.match(path,/\/donor-views\.js(?:\?|$)/);
      return {loadMoneyGraph:async()=>graph,receiptGraph:data=>{assert.equal(data,graph);projections++;return {receiptMeasure:true};},receiptGraphScope:()=> 'Fixture receipt scope'};
    }};
  const load=runInNewContext(app.slice(start,end).replace(/\bimport\(/g,'load(')+';loadMoneyData',context);
  const first=load(),second=load();assert.equal(first,second);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(projections,0,'money consumers retain the donor identity gate');
  identityReady();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(projections,1);assert.equal(yields,1);assert.equal(context.moneyData,null);
  release();assert.equal(await first,graph);assert.equal(await second,graph);assert.equal(context.moneyData,graph);
});

test('main-thread yielding uses the scheduler or an actual timer fallback',async()=>{
  const start=app.indexOf('function yieldMainThread('),end=app.indexOf('\n}',start)+2;
  let scheduled=0;
  const native=runInNewContext(app.slice(start,end)+';yieldMainThread',{scheduler:{yield:async()=>{scheduled++;}}});
  await native();assert.equal(scheduled,1);
  let timer;
  const fallback=runInNewContext(app.slice(start,end)+';yieldMainThread',{setTimeout:fn=>{timer=fn;}});
  let finished=false;const pending=fallback().then(()=>{finished=true;});
  await Promise.resolve();assert.equal(finished,false);timer();await pending;assert.equal(finished,true);
});
