import { test } from 'node:test'
import assert from 'node:assert/strict'
import { correctPressResource, correctedPressTitle } from '../src/press-corrections.ts'

function record(source, id, date, headline, speaker, government, party) {
  const labels = { kind: 'press_release', source, state: source, government, ...(party ? { party } : {}), topic: 'roads' }
  return {
    slug: 'press-' + source + '-' + id,
    title: [speaker, headline, date].filter(Boolean).join(' — '),
    origin: {
      url: (source === 'qld' ? 'https://statements.qld.gov.au/statements/' : 'https://www.premier.vic.gov.au/') + id,
      created: date + 'T00:00:00Z',
      collaborators: speaker ? [speaker] : [],
    },
    usermetadata: { classifications: Object.entries(labels).map(([labelset, label]) => ({ labelset, label })) },
    extra: { metadata: { date, headline } },
    data: { texts: { body: { value: { body: 'The original text mentions Ben Carroll and 2026-12-21.' } } } },
  }
}

function statement() {
  const r = record('vic', 'statement-premier-0', '2026-12-18', 'Statement from the Premier', 'Ben Carroll', 'Carroll (Labor)', 'Labor')
  Object.assign(r.extra.metadata, { role: 'Premier', speaker_from: 'title' })
  return r
}

function namedStatement() {
  const r = record('vic', 'statement-hon-matthew-guy', '2026-12-08', 'Statement from the Hon. Matthew Guy',
    null, 'Carroll (Labor)')
  Object.assign(r.extra.metadata, { nid: '72e1e1e6-7915-4745-a71e-7f3621829fc0', speakers: [],
    speaker_raw: null, role: null, speaker_from: null })
  return r
}

function corrected(r) {
  const original = structuredClone(r)
  const result = correctPressResource(r.slug, r)
  assert.deepEqual(r, original)
  assert.equal(result.data, r.data)
  assert.equal(correctPressResource(r.slug, result), result)
  return result
}

function labels(r) {
  return Object.fromEntries(r.usermetadata.classifications.map(c => [c.labelset, c.label]))
}

test('Queensland corrects only the verified statement dates, including the month boundary', () => {
  for (const [id, before, after] of [
    ['106704', '2026-12-21', '2026-12-22'],
    ['106166', '2026-09-30', '2026-10-01'],
    ['105972', '2026-08-31', '2026-09-01'],
  ]) {
    const r = record('qld', id, before, 'Project — ' + before, 'Minister', 'Crisafulli (LNP)', 'LNP')
    const result = corrected(r)
    assert.equal(result.title, 'Minister — Project — ' + before + ' — ' + after)
    assert.equal(result.title, correctedPressTitle(r.slug, r.title))
    assert.equal(result.extra.metadata.date, after)
    assert.equal(result.origin.created, after + 'T00:00:00Z')
    assert.equal(result.origin.url, r.origin.url)
    assert.equal(result.usermetadata, r.usermetadata)
  }
})

test('Victorian Premier statement corrects the officeholder only on title attribution', () => {
  const original = statement()
  const r = corrected(original)
  assert.equal(r.title, 'Jess Wilson — Statement from the Premier — 2026-12-18')
  assert.equal(correctedPressTitle(original.slug, original.title), r.title)
  assert.deepEqual(r.origin.collaborators, ['Jess Wilson'])
  assert.equal(r.extra, original.extra)
  assert.deepEqual(labels(r), { kind: 'press_release', source: 'vic', state: 'vic', government: 'Wilson (Coalition)', topic: 'roads' })
})

test('an explicitly signed Victorian title requires the verified source node and no competing attribution', () => {
  const original = namedStatement()
  const r = corrected(original)
  assert.deepEqual(r.origin.collaborators, ['Matthew Guy'])
  assert.equal(r.title, 'Matthew Guy — Statement from the Hon. Matthew Guy — 2026-12-08')
  assert.equal(correctedPressTitle(r.slug, original.title), r.title)
  assert.deepEqual(r.extra.metadata, { ...original.extra.metadata, speaker_raw: 'Matthew Guy', speaker_from: 'title' })
  assert.equal(labels(r).government, 'Wilson (Coalition)')
  assert.equal(labels(r).party, undefined)
  for (const edit of [
    x => { x.extra.metadata.nid = 'other' },
    x => { x.extra.metadata.headline = 'A different statement' },
    x => { x.extra.metadata.speakers.push({ name: 'Someone else' }) },
    x => { x.extra.metadata.role = 'Minister' },
    x => { x.extra.metadata.speaker_from = 'attributable' },
    x => { x.extra.metadata.speaker_raw = 'Someone else' },
    x => { x.title = 'Other statement — 2026-12-08' },
    x => { x.origin.url += '-0' },
    x => { x.origin.collaborators.push('Someone else') },
  ]) {
    const x = namedStatement()
    edit(x)
    const y = corrected(x)
    assert.deepEqual(y.origin.collaborators, x.origin.collaborators)
    assert.equal(y.title, x.title)
    assert.equal(y.extra, x.extra)
  }
})

test('Quoted speakers and anonymous releases retain their attribution without a party inferred from government', () => {
  for (const [id, day, speaker] of [
    ['class-2026-celebrates-vce-results-milestone', '2026-12-10', 'Brad Rowswell'],
    ['disaster-assistance-available-bushfire-affected-council-and-communities-victoria', '2026-12-24', 'Kristy McBain'],
    ['fresh-start-victorian-public-service', '2026-12-01', null],
  ]) {
    const r = record('vic', id, day, 'A release', speaker, 'Carroll (Labor)', speaker ? 'Labor' : null)
    const result = corrected(r)
    assert.equal(result.origin, r.origin)
    assert.equal(result.title, r.title)
    assert.equal(labels(result).government, 'Wilson (Coalition)')
    assert.equal(labels(result).party, undefined)
  }
})

test('Mismatched identity, provenance, date and changed affiliations are left intact', () => {
  for (const edit of [
    r => { r.extra.metadata.date = '2026-12-17' },
    r => { r.origin.url += '-other' },
    r => { r.usermetadata.classifications[0].label = 'speech' },
    r => { r.usermetadata.classifications[1].label = 'nsw' },
    r => { r.usermetadata.classifications[2].label = 'federal' },
    r => { r.usermetadata.classifications[3].label = 'Wilson (Coalition)' },
    r => { r.usermetadata.classifications[4].label = 'Liberal' },
    r => { r.usermetadata.classifications.push({ labelset: 'party', label: 'Liberal' }) },
    r => { r.extra.metadata.speaker_from = 'attributable' },
    r => { r.extra.metadata.role = 'Minister' },
    r => { r.origin.collaborators.push('Someone else') },
    r => { r.title = 'Other headline — 2026-12-18' },
  ]) {
    const r = statement()
    edit(r)
    assert.equal(corrected(r), r)
  }
  const q = record('qld', '106704', '2026-12-21', 'Announcement', null, 'Crisafulli (LNP)')
  assert.equal(correctPressResource('press-qld-106688', q), q)
  q.origin.url += '-other'
  assert.equal(corrected(q), q)
  assert.equal(correctedPressTitle('press-qld-106704', 'Announcement — 2026-12-20'), 'Announcement — 2026-12-20')
  assert.equal(correctedPressTitle('press-qld-106377', 'Announcement — 2026-11-16'), 'Announcement — 2026-11-16')
  assert.equal(correctedPressTitle('press-vic-statement-premier', statement().title), statement().title)
  assert.equal(correctedPressTitle('speech-106704', q.title), q.title)
  assert.equal(correctedPressTitle(q.slug, undefined), undefined)
})

test('only the reviewed New Year release gets a second quoted minister in the reader', async t => {
  const { workerFetch } = await import('./helpers/worker-fetch.mjs')
  const original = record('vic', 'celebrate-new-year-safely', '2026-12-30', 'Celebrate the New Year safely', null, 'Wilson (Coalition)')
  original.id = 'd270dfa4c58444a3abb5c2334c262fbc'
  const first = { name: 'Brad Battin', role: 'Minister for Police and Emergency Services' }
  const second = { name: 'David Southwick', role: 'Minister for Melbourne and Minister for Sport, Tourism and Major Events' }
  Object.assign(original.extra.metadata, { nid: 'd0819f73-c6c4-4c3d-8e24-013f52ab101a', speakers: [],
    role: null, speaker_raw: null, speaker_from: null, quoted_speakers: [first] })
  // A short stand-in for the complete source body. A one-character edit still hashes normally.
  const body = original.data.texts.body.value.body
  const digest = crypto.subtle.digest.bind(crypto.subtle)
  t.mock.method(crypto.subtle, 'digest', async (alg, bytes) => {
    if (alg === 'SHA-256' && new TextDecoder().decode(bytes) === body) {
      return Uint8Array.from(Buffer.from('88d5f32d81e88ce2eef0425513668fa56f049d77c1956623f6116eb075cf3d9a', 'hex')).buffer
    }
    return digest(alg, bytes)
  })
  const previous = { fetch: globalThis.fetch, caches: globalThis.caches }
  t.after(() => Object.assign(globalThis, previous))
  globalThis.caches = { default: { async match() {}, async put() {} } }
  const env = { ARAG_ZONE: 'fixture', ARAG_KB_ID: 'test', ARAG_KB_TOKEN: 'fixture', CACHE_EPOCH: 'fixture' }
  async function read(row) {
    globalThis.fetch = async url => {
      assert.equal(new URL(url).hostname, 'fixture.rag.progress.cloud')
      return Response.json(row)
    }
    const response = await workerFetch('/api/resource/' + original.slug, env)
    assert.equal(response.status, 200)
    return response.json()
  }
  const out = await read(original)
  assert.deepEqual(out.metadata, { ...original.extra.metadata, quoted_speakers: [first, second] })
  assert.equal(out.speaker, null)
  assert.equal(out.labels.party, undefined)
  assert.equal(out.text, body)
  for (const edit of [
    row => { row.id += '0' },
    row => { row.slug += '-0' },
    row => { row.origin.url += '-0' },
    row => { row.extra.metadata.nid = 'other' },
    row => { row.extra.metadata.date = '2026-12-29' },
    row => { row.data.texts.body.value.body += '.' },
    row => { row.origin.collaborators.push('Another person') },
    row => { row.extra.metadata.speakers.push({ name: 'Another person' }) },
    row => { row.extra.metadata.quoted_speakers[0].name = 'Another person' },
    row => { row.extra.metadata.quoted_speakers.push(second) },
  ]) {
    const row = structuredClone(original)
    edit(row)
    assert.deepEqual((await read(row)).metadata.quoted_speakers, row.extra.metadata.quoted_speakers)
  }
})

test('public records, search by day and the source reader surface the same repairs', async t => {
  const { workerFetch } = await import('./helpers/worker-fetch.mjs')
  const { build } = await import('esbuild')
  const compiled = await build({ entryPoints: [new URL('../src/tools/corpus-records.ts', import.meta.url).pathname],
    platform: 'node', bundle: true, format: 'esm', write: false })
  const { importBundle } = await import('./fixtures/import-bundle.mjs')
  const { tool } = await importBundle(compiled.outputFiles[0].text, 'press-reader')
  const qld = record('qld', '106704', '2026-12-21', 'Silver project', 'Minister', 'Crisafulli (LNP)', 'LNP')
  const other = record('qld', '106703', '2026-12-21', 'Another project', 'Minister', 'Crisafulli (LNP)', 'LNP')
  const vic = statement()
  const guy = namedStatement()
  const rows = [qld, other, vic, guy]
  const previous = { fetch: globalThis.fetch, caches: globalThis.caches }
  t.after(() => Object.assign(globalThis, previous))
  globalThis.caches = { default: { async match() {}, async put() {} } }
  const searches = []
  const kb = async (path, body) => {
    if (path === '/find') {
      searches.push(body.filter_expression)
      return { resources: body.query === 'Matthew Guy' ? { guy } : { qld, other }, best_matches: [] }
    }
    const row = rows.find(r => path.startsWith('/slug/' + r.slug + '?'))
    assert.ok(row, path)
    return row
  }
  globalThis.fetch = async (url, init) => {
    const u = new URL(url)
    assert.equal(u.hostname, 'fixture.rag.progress.cloud')
    return Response.json(await kb(u.pathname.replace('/api/v1/kb/test', '') + u.search, init?.body && JSON.parse(init.body)))
  }
  const env = { ARAG_ZONE: 'fixture', ARAG_KB_ID: 'test', ARAG_KB_TOKEN: 'fixture', CACHE_EPOCH: 'fixture', PASSAGE_FILL_DAILY_READS: '0' }
  const read = async path => {
    const res = await workerFetch(path, env)
    assert.equal(res.status, 200, path)
    return res.json()
  }
  const premier = await read('/api/resource/' + vic.slug)
  assert.equal(premier.speaker, 'Jess Wilson')
  assert.equal(premier.labels.government, 'Wilson (Coalition)')
  assert.equal(premier.labels.party, undefined)
  assert.equal((await read('/api/resource/' + qld.slug)).metadata.date, '2026-12-22')
  const search = await read('/api/search?q=project&kind=press_release&since=2026-12-22&until=2026-12-22')
  assert.deepEqual(search.results.map(r => [r.slug, r.date]), [[qld.slug, '2026-12-22']])
  const out = await tool.handler({ kb }, { kind: 'press_release', since: '2026-12-22', until: '2026-12-22', query: 'original' })
  assert.deepEqual(out.rows.map(r => r.date), ['2026-12-22'])
  assert.equal(searches.length, 2)
  for (const filter of searches) assert.match(JSON.stringify(filter), /2026-12-21T00:00:00Z/)
  const earlier = await read('/api/search?q=project&kind=press_release&until=2026-12-21')
  assert.deepEqual(earlier.results.map(r => r.slug), [other.slug])
  const resource = await read('/api/resource/' + guy.slug)
  assert.equal(resource.speaker, 'Matthew Guy')
  assert.equal(resource.metadata.speaker_from, 'title')
  assert.equal(resource.url, guy.origin.url)
  const byTitle = await read('/api/search?q=Matthew%20Guy&kind=press_release')
  assert.deepEqual(byTitle.results.map(r => [r.slug, r.speaker]), [[guy.slug, 'Matthew Guy']])
  const source = await tool.handler({ kb }, { kind: 'press_release', record_id: guy.slug })
  assert.equal(source.rows[0].speaker, 'Matthew Guy')
  assert.equal(source.rows[0].source_url, guy.origin.url)
})
