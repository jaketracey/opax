import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grantRecipientUrl, fileKey, noReceiptMatch } from '../public/grants.js';
import { awardMoney, recipientAwardProgram, recipientProgramMatches, recipientSourceUrl } from '../public/grant-recipient.js';

test('a receipt source linked by ABN cannot also identify a different grant ABN', () => {
  const asset = path => JSON.parse(readFileSync(new URL('../public/' + path, import.meta.url), 'utf8'));
  const holders = new Map();
  const links = [];
  for (const jur of ['federal', 'qld']) {
    const index = asset('graph/grants.' + jur + '.json');
    const linked = index.recipients.filter(r => r.d);
    assert.equal(linked.length, index.meta.counts.donor_recipients);
    for (const r of linked) {
      if (!r.id.startsWith('abn:')) continue;
      if (r.d.m === 'abn') holders.set(r.d.e, r.id);
      links.push(r);
    }
    const map = asset(jur === 'federal' ? 'graph/money.json' : 'graph/money.qld.json');
    const profiles = new Set(linked.map(r => r.id));
    const flows = map.edges.filter(e => e.source === 'grantor:' + jur);
    assert.equal(flows.length, map.meta.donors_with_grants);
    for (const flow of flows) {
      const {grants} = map.nodes.find(n => n.id === flow.target);
      assert.ok(profiles.has(grants.rid), grants.rid);
      assert.equal(grants.total, flow.total);
      assert.equal(grants.count, flow.count);
    }
    for (const [abn, other] of [['63942912684', '83791724622'], ['78106094461', '28441859157']]) {
      const recipient = index.recipients.find(r => r.id === 'abn:' + abn);
      const holder = index.recipients.find(r => r.id === 'abn:' + other);
      const details = asset(`grants/${jur}/shard-${String(recipient.sh).padStart(2, '0')}.json`)[fileKey(recipient.id)];
      assert.ok(details.grants.length > 0);
      assert.equal(holder.d.m, 'abn');
      assert.notEqual(recipient.d?.e, holder.d.e);
      assert.notEqual(details.d?.e, holder.d.e);
    }
  }
  for (const r of links) {
    if (holders.has(r.d.e)) assert.equal(r.id, holders.get(r.d.e), r.d.e);
  }
  assert.match(noReceiptMatch('university'), /ABN/);
  assert.match(noReceiptMatch('individual'), /never matched/);
});

test('recipient links preserve jurisdiction and round-trip normalized names safely', () => {
  for (const id of ['abn:64062160614', "name:smith & sons (wa)", "person:anne o'brien"]) {
    const url = new URL(grantRecipientUrl('qld', id), 'https://opax.test');
    assert.equal(url.pathname.split('/')[3], 'qld');
    assert.equal(decodeURIComponent(url.pathname.split('/')[5]), id);
    assert.equal(url.search, '');
  }
});
test('program references preserve ambiguous catalog labels and ignore unexported programs', () => {
  const programs = [{id:'GO1',n:'Shared label',key:'go1'}, {id:'GO2',n:'Shared label',key:'go2'}, {id:'GO3',n:'Shared label'}];
  assert.deepEqual(recipientProgramMatches(programs, 'Shared label').map(p => p.id), ['GO1','GO2']);
  assert.deepEqual(recipientProgramMatches(programs, 'GO2').map(p => p.id), ['GO2']);
  assert.deepEqual(recipientProgramMatches(programs, 'Absent label'), []);
});
test('original award links and source dataset/search links remain distinct', () => {
  assert.equal(recipientSourceUrl('federal', {id:'GA1',guid:'guid-1'}), 'https://www.grants.gov.au/Ga/Show/guid-1');
  assert.equal(new URL(recipientSourceUrl('federal', {id:'GA1'})).searchParams.get('GaId'), 'GA1');
  assert.equal(recipientSourceUrl('qld', {id:'qld-1',guid:'ignored'}), 'https://www.data.qld.gov.au/dataset/b102c881-2c7f-484a-a8b6-b056fe318964');
});
test('a $0.00 award reads as published; a missing value is never shown as $0 (search-hubs-008)', () => {
  assert.equal(awardMoney(0), '$0 (as published)');
  assert.equal(awardMoney(undefined), 'Value not recorded');
  assert.equal(awardMoney(null), 'Value not recorded');
  assert.match(awardMoney(201261003), /^\$201,261,003/);
  assert.match(awardMoney(0.4), /^\$0\.40?$/);
});

test('a missing or failed recipient shows the error state, not a script error', async () => {
  const {JSDOM} = await import('jsdom');
  const {mountGrantRecipient} = await import('../public/grant-recipient.js');
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', {url: 'https://opax.test/money/grants/recipient/federal/abn:1'});
  const saved = {window: globalThis.window, document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, requestAnimationFrame: globalThis.requestAnimationFrame};
  Object.assign(globalThis, {window: dom.window, document: dom.window.document, location: dom.window.location, requestAnimationFrame: fn => setTimeout(fn, 0)});
  try {
    // A missing recipient is the one not-found block: no alert (nothing failed), no retry, the pill to the grants.
    for (const [status, heading, retry, alerts] of [[404, 'No grant recipient at this address', 0, 0], [503, 'Recipient records could not load', 1, 1]]) {
      globalThis.fetch = async () => new Response('{}', {status});
      const root = dom.window.document.getElementById('root');
      const view = mountGrantRecipient(root, {jurisdiction: 'federal', id: 'abn:1'});
      await view.ready;
      const article = root.querySelector('.grant-recipient-page');
      assert.equal(article.getAttribute('aria-busy'), null);
      assert.equal(article.querySelector('h1').textContent, heading);
      assert.equal(article.querySelectorAll('[role="alert"]').length, alerts);
      if (status === 404) {
        assert.equal(article.querySelector('.not-found input[name="q"]').value, '', 'an id is never offered as words');
        assert.equal(article.querySelector('.not-found-more a').getAttribute('href'), '/money/grants');
        assert.doesNotMatch(article.textContent, /abn:1/);
      }
      assert.equal([...article.querySelectorAll('button')].filter(b => b.textContent === 'Try again').length, retry);
      view.destroy();
    }
  } finally {
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});

test('recipient identity keeps a bad source number visible without linking it to the register', async () => {
  const {JSDOM} = await import('jsdom');
  const {mountGrantRecipient} = await import('../public/grant-recipient.js');
  const dom = new JSDOM('<main></main>', {url: 'https://opax.test/money/grants'});
  const saved = {document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, window: globalThis.window};
  Object.assign(globalThis, {window: dom.window, document: dom.window.document, location: dom.window.location});
  try {
    for (const [abn, valid] of [['39497690291', false], ['96010643909', true]]) {
      const id = 'abn:' + abn;
      const data = {id, abn, abn_method:'source', n:'Example', k:'company', jur:'qld', grants:[], by:{}, t:0, c:0};
      globalThis.fetch = async path => {
        if (path === '/graph/grants.qld.json') return Response.json({meta:{}, recipients:[{id,sh:0}], programs:[]});
        if (path === '/grants/qld/shard-00.json') return Response.json({[fileKey(id)]:data});
        return Response.json({});
      };
      const root = document.querySelector('main');
      const view = mountGrantRecipient(root, {jurisdiction:'qld', id});
      await view.ready;
      const identity = root.querySelector('#recipient-identity');
      assert.ok(identity, root.textContent);
      assert.match(identity.textContent, valid ? /96 010 643 909/ : /39497690291 .*checksum/);
      const register = identity.querySelector('a[href*="abr.business.gov.au"]');
      assert.equal(register?.href, valid ? 'https://abr.business.gov.au/ABN/View?abn=' + abn : undefined);
      view.destroy();
    }
  } finally {
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});

test('federal award comparisons use the linked round and ignore an apparent label match', () => {
  const rounds = [{ key: 'a', id: 'GO1', n: 'Other heading' }, { key: 'b', id: 'GO2', n: 'Shared label' }];
  assert.equal(recipientAwardProgram(rounds, { pr: 'Shared label', pid: 'GO1' }), rounds[0]);
  assert.equal(recipientAwardProgram(rounds, { pr: 'Shared label' }), undefined);
  assert.equal(recipientAwardProgram(rounds, { pr: 'Shared label', pid: 'GO9' }), undefined);
});

test('the selected award precedes recipient actions and both breakdown tables are keyboard accessible', async () => {
  const {JSDOM} = await import('jsdom');
  const {mountGrantRecipient} = await import('../public/grant-recipient.js');
  const id = 'abn:96010643909', path = grantRecipientUrl('federal', id);
  const dom = new JSDOM('<main></main>', {url: 'https://opax.test' + path + '?award=GA123-A1'});
  const saved = {document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, window: globalThis.window};
  Object.assign(globalThis, {window: dom.window, document: dom.window.document, location: dom.window.location});
  const grant = {n:'Project', ag:'Agency', fy:'2025-26', s:'2026-02-16', v:55000};
  const data = {id, n:'Example Ltd', jur:'federal', k:'company', t:110000, c:2, grants:[{...grant,id:'GA123'},{...grant,id:'GA123-A1'}],
    by:{'2025-26':[110000,2]}, agencies:[['Agency',110000]]};
  globalThis.fetch = async url => {
    if (url === '/graph/grants.federal.json') return Response.json({meta:{}, recipients:[{id,sh:0}], programs:[]});
    if (url === '/grants/federal/shard-00.json') return Response.json({[fileKey(id)]:data});
    return Response.json({});
  };
  const root = document.querySelector('main');
  const view = mountGrantRecipient(root, {jurisdiction:'federal',id});
  try {
    await view.ready;
    const award = root.querySelector('#featured-award');
    assert.match(award.textContent,/GA123-A1.*\$55,000.*2025-26/);
    assert.ok(root.querySelector('#featured-award + .grant-recipient-actions a[download]'));
    assert.equal(new URL(award.querySelector('a').href).searchParams.get('GaId'),'GA123-A1');
    const tables = [...root.querySelectorAll('#recipient-breakdown [role="region"][tabindex="0"] > table')];
    assert.deepEqual(tables.map(t=>t.caption.textContent),['Award value by financial year','By agency']);
    for (const table of tables) assert.equal(table.parentElement.getAttribute('aria-label'),table.caption.textContent);
    const region = tables[0].parentElement;
    Object.defineProperties(region, {clientWidth:{value:240}, scrollWidth:{value:544}});
    const press = (key, target=region, options={}) => target.dispatchEvent(new window.KeyboardEvent('keydown', {key, bubbles:true, cancelable:true, ...options}));
    assert.equal(press('ArrowRight'), false);
    assert.ok(region.scrollLeft > 0);
    assert.equal(press('ArrowLeft'), false);
    assert.equal(region.scrollLeft, 0);
    assert.equal(press('ArrowRight', region, {altKey:true}), true);
    assert.equal(press('ArrowRight', tables[0]), true);
    assert.equal(press('ArrowRight', tables[1].parentElement), true);
    assert.equal(press('ArrowDown'), true);
  } finally {
    view.destroy();
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});

test('published federal links agree with the award and recipient on each program page', () => {
  const asset = path => JSON.parse(readFileSync(new URL('../public/' + path, import.meta.url), 'utf8'));
  const index = asset('graph/grants.federal.json');
  const awards = new Map();
  for (const program of index.programs.filter(p => p.key)) {
    const detail = asset('grants/federal/programs/' + program.key + '.json');
    assert.equal(detail.id, program.id);
    for (const row of detail.grants) {
      assert.ok(!awards.has(row.id), row.id);
      awards.set(row.id, { pid: program.id, rid: row.rid });
    }
  }
  let linked = 0;
  for (let i = 0; i < index.meta.shards; i++) {
    const shard = asset('grants/federal/shard-' + String(i).padStart(2, '0') + '.json');
    for (const recipient of Object.values(shard)) {
      for (const grant of recipient.grants) {
        const match = awards.get(grant.id);
        assert.equal(grant.pid, match?.pid, grant.id);
        if (match) {
          assert.equal(match.rid, recipient.id, grant.id);
          linked++;
        }
      }
    }
  }
  assert.ok(linked > 0);
});

test('Queensland drilldown keeps the reporting year distinct from the agreement start and bounds the selected record', async () => {
  const {JSDOM} = await import('jsdom');
  const {mountGrantRecipient} = await import('../public/grant-recipient.js');
  const id = 'abn:96010643909', base = grantRecipientUrl('qld', id);
  const dom = new JSDOM('<main></main>', {url: 'https://opax.test' + base});
  const saved = {document: globalThis.document, location: globalThis.location, fetch: globalThis.fetch, window: globalThis.window};
  Object.assign(globalThis, {window: dom.window, document: dom.window.document, location: dom.window.location});
  const grants = Array.from({length: 22}, (_, i) => ({
    id:'qld-' + (i + 1), n:'School equipment', ag:'Education', fy:'2023-24', v:3000, s:'2024-06-30',
  }));
  delete grants[20].s;
  grants[21].s = '2024-07-01';
  const data = {id, n:'Example Ltd', k:'company', t:66000, c:22, grants};
  globalThis.fetch = async url => {
    if (url === '/graph/grants.qld.json') return Response.json({meta:{},recipients:[{id,sh:0}]});
    if (url === '/grants/qld/shard-00.json') return Response.json({[fileKey(id)]:data});
    return Response.json({});
  };
  const root = document.querySelector('main');
  async function select(row) {
    window.history.replaceState(null, '', base + '?expenditure=' + row);
    const view = mountGrantRecipient(root, {jurisdiction:'qld',id});
    await view.ready;
    return view;
  }
  try {
    for (const [number, expected] of [[1,'2024-06-30'], [21,'Not recorded'], [22,'2024-07-01 (after the spending year)']]) {
      const view = await select('qld-' + number);
      const selected = root.querySelector('#featured-award');
      assert.match(selected.textContent, /Queensland spending.*2023-24.*\$3,000.*School equipment/);
      assert.doesNotMatch(selected.textContent, /GrantConnect|award|payment date/i);
      const facts = Object.fromEntries([...selected.querySelectorAll('dt')].map(dt=>[dt.textContent,dt.nextElementSibling.textContent]));
      assert.equal(facts['OPAX row ID'], 'qld-' + number);
      assert.equal(facts['Agreement start'], expected);
      assert.equal(selected.querySelector('a').href, recipientSourceUrl('qld',grants[number-1]));
      assert.equal(root.querySelector('.grant-recipient-records').start, number > 20 ? 21 : 1);
      view.destroy();
    }
    for (const invalid of ['qld-23','qld-1&expenditure=qld-2','qld-1&award=GA123','qld-1%3Cimg%3E']) {
      const view = await select(invalid);
      assert.equal(root.querySelector('#featured-award'),null);
      assert.match(root.textContent,/spending record is unavailable/);
      assert.doesNotMatch(root.textContent,/qld-23|<img>|Example Ltd/);
      assert.equal(root.querySelector('a').getAttribute('href'),'/money/grants?jur=qld');
      view.destroy();
    }
  } finally {
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});
