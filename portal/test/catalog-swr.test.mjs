import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const fixture = JSON.parse(readFileSync(new URL('./fixtures/catalog-swr.json', import.meta.url), 'utf8'));
const parsed = ts.createSourceFile('index.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = new Set(['cachedJson', 'cachedJsonRefreshes', 'catalogWarmup', 'CACHED_JSON_HARD_TTL',
  'AGGREGATE_UPSTREAM_TIMEOUT_MS', 'AGGREGATE_WARM_TIMEOUT_MS', 'aggregateFetch', 'aggregateBatch', 'aggregatePages', 'warmCatalog', 'withCacheStatus',
  'facetCounts', 'labelClause', 'anyClause', 'CATALOG_CELL_CAP', 'CHAMBER_FACET', 'CHAMBERED_KINDS', 'catalogCells', 'topicCensus',
  'apiStats', 'apiTopics', 'apiTopic', 'apiParties', 'apiTide', 'apiPersonTopics', 'apiMatrix',
  'TOPIC_SLUGS', 'STATS_CACHE_TTL', 'TOPIC_FILTER_PREFIX', 'PARTY_FACET', 'STATE_FACET',
  'KIND_FACET', 'SPEECH_FILTER', 'DECADE_FILTER_PREFIX', 'TIDE_DECADES', 'MATRIX_PARTY_CAP']);
const selected = parsed.statements.filter(node => ts.isFunctionDeclaration(node)
  ? names.has(node.name?.text)
  : ts.isVariableStatement(node) && node.declarationList.declarations.some(d => names.has(d.name.getText(parsed))));
// Execute the actual scheduled handler with unrelated external jobs stubbed.
const exported = parsed.statements.find(ts.isExportAssignment).expression.expression;
const scheduled = exported.properties.find(p => p.name?.getText(parsed) === 'scheduled');
const code = ts.transpileModule(selected.map(n => n.getText(parsed)).join('\n')
  + '\nconst worker = {' + scheduled.getText(parsed) + '};'
  + '\nglobalThis.api = {cachedJson, catalogCells, topicCensus, apiStats, apiTopics, apiTopic, apiParties, apiTide, apiPersonTopics, apiMatrix, warmCatalog, worker, TOPIC_SLUGS};',
  {compilerOptions: {target: ts.ScriptTarget.ES2022}}).outputText;

const deferred = () => {let resolve; const promise = new Promise(r => {resolve = r;}); return {promise, resolve};};

function harness({upstream, timeout = AbortSignal.timeout.bind(AbortSignal)} = {}) {
  const rows = new Map(), waits = [], writes = [], calls = [], jobs = [];
  const env = {ARAG_KB_ID: 'fixture-kb', ARAG_KB_TOKEN: 'fixture-token'};
  let now = Date.parse('2026-10-13T10:00:00Z');
  class Clock extends Date {constructor(...args) {super(...(args.length ? args : [now]));} static now() {return now;}}
  const keyOf = key => typeof key === 'string' ? key : key.url;
  const context = {
    Request, Response, URL, Date: Clock, console: {log() {}, error() {}},
    AbortSignal: {timeout},
    caches: {default: {
      async match(key) {return rows.get(keyOf(key))?.clone();},
      async put(key, response) {writes.push(keyOf(key)); rows.set(keyOf(key), response.clone());},
    }},
    json: (value, status = 200) => Response.json(value, {status}),
    kbFetch: async (_env, path, init) => {
      calls.push({path, init});
      return upstream ? upstream(path, init) : Response.json(path === '/counters' ? fixture.counters : fixture.catalog);
    },
    INDEXNOW_CRON: '*/5 * * * *', REPLY_EMAIL_CRON: '*/5 * * * *',
    runIndexNow: async () => {jobs.push('indexnow');},
    expireVoiceSessions: async () => {jobs.push('expiry');},
    deliverReplyEmails: async () => {jobs.push('email');},
    runSocialPublication: async () => {jobs.push('social');},
    // No published estimates calendar here, so the warm-up reads no estimates rounds
    // (their reads are covered by estimates-browse.test.mjs); the counts below stay exact.
    assetJson: async () => {throw new Error('no asset fixture');},
    MAX_SPEAKER_CHARS: 160, NAME_RE: /^[\w ]+$/,
    canonicalSpeaker: name => name, foldName: name => name.toLowerCase(), loadPeople: async () => ({byFold: new Map()}), speakerAttribution: async () => null, speakerPrints: async () => null,
  };
  runInNewContext(code, context);
  const ctx = {waitUntil(promise) {waits.push(promise);}};
  const seed = (path, value = {count: 10}, age = 3601, headers = {}) => rows.set('https://opax.com.au' + path,
    Response.json(value, {headers: {'cache-control': 'public, max-age=604800',
      'x-opax-cached-at': new Clock(now - age * 1000).toISOString(), ...headers}}));
  return {api: context.api, rows, calls, writes, waits, jobs, ctx, env, seed,
    advance: ms => {now += ms;}, drain: async () => {await Promise.all(waits.splice(0));}};
}

test('fresh stats hit gives the browser only the remaining time before refresh', async () => {
  const h = harness(); h.seed('/api/stats', {resources: 10}, 3599);
  const out = await h.api.apiStats(h.env, h.ctx);
  assert.equal(out.headers.get('x-opax-cache'), 'HIT');
  assert.equal(out.headers.get('cache-control'), 'public, max-age=1');
  assert.deepEqual(await out.json(), {resources: 10});
  assert.equal(h.calls.length, 0); assert.equal(h.waits.length, 0); assert.equal(h.writes.length, 0);
});

test('stale hit returns before a successful background rebuild lands with a seven-day storage TTL', async () => {
  const gate = deferred(), h = harness(); h.seed('/api/topics');
  let builds = 0;
  const build = async () => {builds++; await gate.promise; return Response.json({count: 20});};
  const out = await h.api.cachedJson('/api/topics', build, h.ctx);
  assert.equal(out.headers.get('x-opax-cache'), 'STALE');
  assert.equal(out.headers.get('cache-control'), 'public, max-age=600');
  assert.deepEqual(await out.json(), {count: 10});
  assert.equal(builds, 1); assert.equal(h.writes.length, 0); assert.equal(h.waits.length, 1);
  gate.resolve(); await h.drain();
  const stored = h.rows.get('https://opax.com.au/api/topics');
  assert.equal(stored.headers.get('cache-control'), 'public, max-age=604800');
  assert.equal(stored.headers.get('x-opax-cached-at'), '2026-10-13T10:00:00.000Z');
  assert.deepEqual(await stored.clone().json(), {count: 20});
  const hit = await h.api.cachedJson('/api/topics', build, h.ctx);
  assert.equal(hit.headers.get('x-opax-cache'), 'HIT'); assert.equal(builds, 1);
});

test('non-OK and thrown background rebuilds keep the stale body and original timestamp, and allow retries', async () => {
  for (const failure of [() => Response.json({error: 'catalog failed'}, {status: 502}), () => {throw Error('offline');}]) {
    const h = harness(); h.seed('/api/topics');
    const previous = h.rows.get('https://opax.com.au/api/topics');
    const out = await h.api.cachedJson('/api/topics', async () => failure(), h.ctx);
    assert.equal(out.headers.get('x-opax-cache'), 'STALE'); assert.deepEqual(await out.json(), {count: 10});
    await h.drain(); assert.equal(h.writes.length, 0);
    assert.equal(h.rows.get('https://opax.com.au/api/topics'), previous);
    await h.api.cachedJson('/api/topics', async () => Response.json({count: 30}), h.ctx);
    await h.drain(); assert.deepEqual(await h.rows.get('https://opax.com.au/api/topics').clone().json(), {count: 30});
  }
});

test('cold upstream non-OK and exceptions return the existing 502 JSON and are not cached', async () => {
  for (const upstream of [async () => new Response(null, {status: 503}), async () => {throw Error('offline');}]) {
    const h = harness({upstream});
    const out = await h.api.apiTopic('housing', h.env, h.ctx);
    assert.equal(out.status, 502); assert.deepEqual(await out.json(), {error: 'catalog failed'});
    assert.equal(out.headers.get('x-opax-cache'), 'MISS'); assert.equal(h.writes.length, 0);
  }
});

test('cold aggregate timeout is set to 60 seconds and an abort becomes 502', async () => {
  const controller = new AbortController(), deadlines = [], started = deferred();
  const h = harness({timeout: ms => {deadlines.push(ms); return controller.signal;},
    upstream: (_path, {signal}) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {once: true}); started.resolve();
    })});
  const request = h.api.apiTopic('housing', h.env, h.ctx);
  await started.promise; controller.abort(new DOMException('Timed out', 'TimeoutError'));
  const out = await request;
  // The census plan's two faceted reads come first; nothing else opens until they answer.
  assert.deepEqual(deadlines, [60000, 60000]);
  assert.equal(out.status, 502); assert.deepEqual(await out.json(), {error: 'catalog failed'});
  assert.equal(h.writes.length, 0);
});

test('cold requests keep one build alive and receive independent bodies, headers and status', async () => {
  const h = harness(), gate = deferred(), started = deferred();
  let builds = 0;
  const request = () => h.api.cachedJson('/api/tide?scope=all', async () => {
    builds++; started.resolve(); await gate.promise;
    return Response.json({scope: 'all'}, {headers: {'x-result': 'shared', 'cache-control': 'no-store'}});
  }, h.ctx);
  const first = request(), second = request();
  await started.promise;
  assert.equal(h.waits.length, 1, 'the owner protects the build if the first client disconnects');
  gate.resolve();
  const a = await first, b = await second;
  assert.equal(builds, 1);
  a.headers.set('x-result', 'first');
  assert.equal(b.headers.get('x-result'), 'shared');
  for (const out of [a, b]) {
    assert.equal(out.status, 200);
    assert.equal(out.headers.get('x-opax-cache'), 'MISS');
    assert.deepEqual(await out.json(), {scope: 'all'});
  }
  assert.equal(h.writes.length, 0);
  await h.drain();
});

test('a stranded cold build expires and cannot overwrite or evict its replacement', async () => {
  const h = harness(), old = deferred(), next = deferred();
  const path = '/api/tide?scope=all';
  let builds = 0;
  const request = () => h.api.cachedJson(path, async () => {
    const attempt = ++builds;
    await (attempt === 1 ? old : next).promise;
    return Response.json({attempt});
  }, h.ctx);
  const first = request(); await new Promise(resolve => setImmediate(resolve));
  h.advance(61000);
  const second = request(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(builds, 2);
  old.resolve(); await first;
  assert.equal(h.writes.length, 0);
  const third = request(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(builds, 2);
  next.resolve();
  for (const out of await Promise.all([second, third])) assert.deepEqual(await out.json(), {attempt: 2});
  assert.equal(h.writes.length, 1);
  assert.equal((await request()).headers.get('x-opax-cache'), 'HIT');
  await h.drain();
});

test('concurrent stale requests share one topic rebuild per key, and topic pages share one census rebuild', async () => {
  const gate = deferred(); let active = 0;
  const h = harness({upstream: async (path, init) => {
    active++; await gate.promise; active--;
    return Response.json(fixture.catalog);
  }});
  h.seed('/api/topic/housing'); h.seed('/api/topic/health');
  const responses = await Promise.all(Array.from({length: 8}, () => h.api.apiTopic('housing', h.env, h.ctx)));
  // One rebuild for the key, which opens the census plan's two faceted reads.
  assert.equal(h.calls.length, 2); assert.equal(active, 2); assert.equal(h.waits.length, 9, 'eight stale readers and the cold census');
  for (const out of responses) {assert.equal(out.headers.get('x-opax-cache'), 'STALE'); assert.deepEqual(await out.json(), {count: 10});}
  await h.api.apiTopic('health', h.env, h.ctx);
  assert.equal(h.calls.length, 2, 'the second topic waits on the census already being counted');
  gate.resolve(); await h.drain();
  // Census: plan 2 + one cell; then each topic's party and state facets.
  assert.equal(h.calls.length, 3 + 2 * 2); assert.equal(h.writes.length, 3);
  h.advance(3601000); await h.api.apiTopic('housing', h.env, h.ctx); await h.drain(); await h.drain();
  // Housing's own two facets, plus the stale census recounted in the background.
  assert.equal(h.calls.length, 7 + 2 + 3, 'completed work leaves no lock behind');
});

test('legacy entries without a timestamp are served stale and migrated in the background', async () => {
  const h = harness(); h.seed('/api/topics', {count: 10}, 0, {'x-opax-cached-at': ''});
  const out = await h.api.apiTopics(h.env, h.ctx);
  assert.equal(out.headers.get('x-opax-cache'), 'STALE'); await h.drain();
  assert.deepEqual(h.writes, ['https://opax.com.au/api/topic-census', 'https://opax.com.au/api/topics']);
});

test('all other cachedJson callers retain their browser TTL and schedule stale rebuilds', async () => {
  const h = harness();
  const cases = [
    ['/api/parties', () => h.api.apiParties(h.env, h.ctx), 600],
    ['/api/tide?scope=federal', () => h.api.apiTide(new URL('https://opax.com.au/api/tide'), h.env, h.ctx), 600],
    ['/api/person-topics?name=Example%20Member&scope=speeches-only-v4', () => h.api.apiPersonTopics(new URL('https://opax.com.au/api/person-topics?name=Example%20Member'), h.env, h.ctx), 600],
    ['/api/matrix', () => h.api.apiMatrix(h.env, h.ctx), 900],
  ];
  for (const [path, invoke, ttl] of cases) {
    h.seed(path, {saved: path}, ttl + 1);
    const out = await invoke();
    assert.equal(out.headers.get('x-opax-cache'), 'STALE');
    assert.equal(out.headers.get('cache-control'), 'public, max-age=' + ttl);
    assert.deepEqual(await out.json(), {saved: path}); await h.drain();
  }
  // The matrix rebuild also counted (and stored) the topic census it reads.
  assert.equal(h.writes.length, 5); assert.ok(h.writes.includes('https://opax.com.au/api/topic-census'));
});

test('successful cold stats, topics and topic responses keep the current payload shapes', async () => {
  const h = harness();
  assert.deepEqual(await (await h.api.apiStats(h.env, h.ctx)).json(), {
    resources: 120, paragraphs: 480, kinds: {speech: 100}, speeches_by_state: {federal: 30},
  });
  const topics = await (await h.api.apiTopics(h.env, h.ctx)).json();
  assert.equal(topics.labelled, 100); assert.equal(topics.topics.length, 21);
  assert.deepEqual(topics.topics.find(t => t.slug === 'housing'), {slug: 'housing', count: 30});
  assert.deepEqual(await (await h.api.apiTopic('housing', h.env, h.ctx)).json(), {
    slug: 'housing', count: 100, labelled: 100, parties: [['Example Party', 30]], states: [['federal', 30, 1]],
  });
});

test('stats keeps its partial cold response but never overwrites complete stale stats with a failed facet', async () => {
  const h = harness({upstream: async path => path.includes('faceted=') ? new Response(null, {status: 503}) : Response.json(fixture.counters)});
  const partial = await h.api.apiStats(h.env, h.ctx);
  assert.equal(partial.status, 200);
  assert.deepEqual(await partial.json(), {...fixture.counters, kinds: null, speeches_by_state: null});
  assert.equal(h.writes.length, 0);
  h.seed('/api/stats', {resources: 120, kinds: {speech: 100}}, 3601);
  const previous = h.rows.get('https://opax.com.au/api/stats');
  const stale = await h.api.apiStats(h.env, h.ctx);
  assert.equal(stale.headers.get('x-opax-cache'), 'STALE');
  assert.equal(stale.headers.get('cache-control'), 'no-store'); await h.drain();
  assert.equal(h.rows.get('https://opax.com.au/api/stats'), previous);
});

test('existing five-minute scheduled handler warms every stale or missing aggregate with at most four upstream calls; fresh entries cost nothing', async () => {
  let active = 0, peak = 0;
  // Keep connections counted until the response body is consumed, as Workers does.
  const tracked = harness({upstream: async path => {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    const bytes = new TextEncoder().encode(JSON.stringify(path === '/counters' ? fixture.counters : fixture.catalog));
    return new Response(new ReadableStream({type: 'bytes', pull(controller) {
      controller.enqueue(bytes); controller.close(); active--;
    }}), {headers: {'content-type': 'application/json'}});
  }});
  tracked.seed('/api/stats', {old: true}, 0); tracked.seed('/api/topics', {old: true}, 0);
  await tracked.api.worker.scheduled({cron: '*/5 * * * *', scheduledTime: Date.now()}, tracked.env, tracked.ctx);
  assert.equal(peak, 4); assert.equal(active, 0);
  // Stats and topics were seeded fresh (age 0). Built: the census (plan 2 + one cell), /api/parties (1),
  // /api/matrix (21), both tide scopes (8 each) and the 21 topic pages (2 each, on the shared census).
  assert.equal(tracked.calls.length, 3 + 1 + 21 + 16 + 21 * 2); assert.equal(tracked.writes.length, 26);
  assert.equal(tracked.writes[0], 'https://opax.com.au/api/topic-census', 'the census is counted before its readers');
  for (const path of ['/api/parties', '/api/matrix', '/api/tide?scope=federal', '/api/tide?scope=all']) {
    assert.ok(tracked.rows.has('https://opax.com.au' + path), path + ' is warmed');
  }
  assert.deepEqual(await tracked.rows.get('https://opax.com.au/api/stats').clone().json(), {old: true});
  assert.deepEqual(tracked.jobs, ['indexnow', 'expiry', 'email']);
  assert.equal(tracked.waits.length, 0, 'cron awaits the whole warm-up');
  for (const slug of tracked.api.TOPIC_SLUGS) assert.ok(tracked.rows.has('https://opax.com.au/api/topic/' + slug));
});

test('warm-up waits for sibling reads after an early rejection and consumes non-OK bodies before advancing', async () => {
  let active = 0, peak = 0, failures = 0;
  const h = harness({upstream: async path => {
    active++; peak = Math.max(peak, active);
    if (path === '/counters') {active--; throw Error('early network failure');}
    await new Promise(resolve => setTimeout(resolve, 2));
    const status = path.includes('/housing') ? 503 : 200;
    failures += status === 503 ? 1 : 0;
    const bytes = new TextEncoder().encode(JSON.stringify(fixture.catalog));
    return new Response(new ReadableStream({type: 'bytes', pull(controller) {
      controller.enqueue(bytes); controller.close(); active--;
    }}), {status, headers: {'content-type': 'application/json'}});
  }});
  h.seed('/api/stats', {resources: 10}); h.seed('/api/topic/housing');
  await h.api.worker.scheduled({cron: '*/5 * * * *'}, h.env, h.ctx);
  // Housing fails twice on its own page and once in the matrix, which stops at that batch of four.
  assert.equal(peak, 4); assert.equal(active, 0); assert.equal(failures, 3);
  assert.equal(h.calls.length, 3 + 3 + 1 + 1 + 8 + 16 + 21 * 2); assert.equal(h.writes.length, 25);
  assert.deepEqual(await h.rows.get('https://opax.com.au/api/topic/housing').clone().json(), {count: 10});
});

test('scheduled warming continues after one endpoint fails and stays out of the social schedule', async () => {
  const h = harness({upstream: async path => path === '/counters' ? new Response(null, {status: 503}) : Response.json(fixture.catalog)});
  h.seed('/api/stats', {resources: 10}, 3601);
  await h.api.worker.scheduled({cron: '*/5 * * * *'}, h.env, h.ctx);
  assert.equal(h.writes.length, 27);
  assert.deepEqual(await h.rows.get('https://opax.com.au/api/stats').clone().json(), {resources: 10});
  const social = harness();
  await social.api.worker.scheduled({cron: '0,5,10 22 * * *'}, social.env, social.ctx);
  assert.deepEqual(social.jobs, ['social']); assert.equal(social.calls.length, 0);
});

test('overlapping warm-up ticks share one run per isolate and release the lock when complete', async () => {
  const gate = deferred();
  const h = harness({upstream: async path => {await gate.promise; return Response.json(path === '/counters' ? fixture.counters : fixture.catalog);}});
  const first = h.api.warmCatalog(h.env, h.ctx);
  const second = h.api.warmCatalog(h.env, h.ctx);
  gate.resolve(); await Promise.all([first, second]);
  assert.equal(h.calls.length, 87); assert.equal(h.writes.length, 28);
  // A later tick finds every entry fresh and makes no upstream calls.
  await h.api.warmCatalog(h.env, h.ctx);
  assert.equal(h.calls.length, 87); assert.equal(h.writes.length, 28);
});

// A catalog shaped like 14 Oct's: three chambers over speeches and divisions, one unchambered kind.
const TOPIC = '/classification.labels/topic', STATE = '/classification.labels/state';
const facet = (prefix, counts) => Object.fromEntries(Object.entries(counts).map(([k, n]) => [`${prefix}/${k}`, n]));
// Clauses are built inside the test's VM realm; compare them as plain data.
const plain = value => JSON.parse(JSON.stringify(value));
const page = (total, facets = {}) => Response.json({fulltext: {total, facets}});
function shapedCatalog({chambers = {representatives: 250000, senate: 200000, nsw_la: 90000}} = {}) {
  const cellReads = [];
  const upstream = async (path, init) => {
    if (path === '/counters') return Response.json({resources: 545000, paragraphs: 9});
    // The catalog stopped answering bare labelset and all-speech filters after the 14 Oct nightly.
    assert.ok(!/filters=\/classification\.labels\/(topic|party)(&|$)/.test(path), 'no bare labelset filter: ' + path);
    assert.ok(!path.includes('filters=/classification.labels/kind/speech'), 'no all-speech filter: ' + path);
    if (path.startsWith('/catalog?faceted=/classification.labels/chamber&')) return page(545000, {'/classification.labels/chamber': facet('/classification.labels/chamber', chambers)});
    if (path.startsWith('/catalog?faceted=/classification.labels/kind&')) return page(545000, {'/classification.labels/kind': facet('/classification.labels/kind', {speech: 530000, division: 10000, bill: 5000})});
    if (path.startsWith('/catalog?faceted=/classification.labels/state&page_size=0')) return page(545000, {[STATE]: facet(STATE, {federal: 455000, nsw: 90000})});
    if (path.startsWith(`/catalog?faceted=${TOPIC}&`)) return page(545000, {[TOPIC]: facet(TOPIC, {housing: 40000, health: 90000})});
    if (path.includes(`filters=${TOPIC}/housing`)) {
      const facets = path.includes('faceted=' + STATE) ? {[STATE]: facet(STATE, {federal: 30000, nsw: 10000})}
        : {'/classification.labels/party': facet('/classification.labels/party', {'Example Party': 25000})};
      return page(40000, facets);
    }
    if (path === '/catalog') {
      const {resource} = init.body.filter_expression;
      const text = JSON.stringify(resource);
      if (!text.includes('"topic"')) {
        // Stats: the parliaments of everything that is not a speech.
        assert.deepEqual(plain(resource), {or: [{prop: 'label', labelset: 'kind', label: 'division'}, {prop: 'label', labelset: 'kind', label: 'bill'}]});
        return page(15000, {[STATE]: facet(STATE, {federal: 12000, nsw: 3000})});
      }
      cellReads.push(resource.and[1]);
      if (text.includes('representatives')) return page(180000, {[STATE]: facet(STATE, {federal: 180000})});
      return page(150000, {[STATE]: facet(STATE, {federal: 100000, nsw: 50000})});
    }
    return page(0);
  };
  return {upstream, cellReads};
}

test('the topic census sums disjoint cells of at most 300k, and every topic aggregate shares it', async () => {
  const shaped = shapedCatalog(), h = harness({upstream: shaped.upstream});
  const topics = await (await h.api.apiTopics(h.env, h.ctx)).json();
  assert.equal(topics.labelled, 330000);
  assert.deepEqual(topics.topics.find(t => t.slug === 'health'), {slug: 'health', count: 90000});
  // Chambers packed largest first; the unchambered kind fills the first cell.
  const label = (labelset, l) => ({prop: 'label', labelset, label: l});
  assert.deepEqual(plain(shaped.cellReads), [
    {or: [label('chamber', 'representatives'), label('kind', 'bill')]},
    {or: [label('chamber', 'senate'), label('chamber', 'nsw_la')]},
  ]);
  const topic = await (await h.api.apiTopic('housing', h.env, h.ctx)).json();
  assert.equal(topic.count, 40000); assert.equal(topic.labelled, 330000);
  assert.deepEqual(topic.states, [['nsw', 10000, 10000 / 50000], ['federal', 30000, 30000 / 280000]]);
  assert.equal(shaped.cellReads.length, 2, 'the topic page read the stored census');
});

test('a census whose cells would miss or double-count records fails closed and is not cached', async () => {
  const shaped = shapedCatalog({chambers: {representatives: 250000, senate: 200000}}), h = harness({upstream: shaped.upstream});
  const out = await h.api.apiTopics(h.env, h.ctx);
  assert.equal(out.status, 502); assert.deepEqual(await out.json(), {error: 'catalog failed'});
  assert.equal(h.writes.length, 0); assert.equal(shaped.cellReads.length, 0);
  assert.equal((await h.api.apiTopic('housing', h.env, h.ctx)).status, 502);
});

test('speeches by parliament are every record less the records that are not speeches', async () => {
  const h = harness({upstream: shapedCatalog().upstream});
  const stats = await (await h.api.apiStats(h.env, h.ctx)).json();
  assert.deepEqual(stats.kinds, {speech: 530000, division: 10000, bill: 5000});
  assert.deepEqual(stats.speeches_by_state, {federal: 443000, nsw: 87000});
  assert.equal(h.writes.length, 1);
});
