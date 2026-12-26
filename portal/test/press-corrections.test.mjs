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
  const rows = [qld, other, vic]
  const previous = { fetch: globalThis.fetch, caches: globalThis.caches }
  t.after(() => Object.assign(globalThis, previous))
  globalThis.caches = { default: { async match() {}, async put() {} } }
  const searches = []
  const kb = async (path, body) => {
    if (path === '/find') {
      searches.push(body.filter_expression)
      return { resources: { qld, other }, best_matches: [] }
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
})
