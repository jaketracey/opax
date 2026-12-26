import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const compiled = await build({
  entryPoints: [new URL('../src/tools/interests.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'browser',
})
const { tool } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'))

function fixture(registers, aliases, pay) {
  const people = Object.fromEntries(Object.entries(registers).map(([id, { name }]) => [id, { name }]))
  const assets = { '/interests/index.json': { people, _by_name: aliases }, '/pay.json': pay }
  for (const [id, register] of Object.entries(registers)) assets[`/interests/${id}.json`] = register
  return args => tool.handler({ asset: async path => assets[path] ?? null }, args)
}

const register = (name, chamber, description) => ({
  name, chamber, jurisdiction: chamber === 'qld_la' ? 'qld' : 'federal', as_at: '2026-10-01',
  source_url: `https://example.test/${chamber}`,
  buckets: { gifts: { count: 1, items: [{ description, kind: 'statement', holder: 'self' }] } },
})

test('shared printed names require scope and preserve the distinct federal alias', async () => {
  const person = 'Taylor Example'
  const call = fixture({
    1: register(person, 'house', 'House item'),
    'n-taylor-example': register(person, 'qld_la', 'Queensland item'),
  }, { 'taylor example': '1', 'tay example': '1' })
  const ambiguous = await call({ person })
  assert.deepEqual(ambiguous.rows, [])
  assert.match(ambiguous.notes[0], /Several register members/)
  for (const scope of [{ jurisdiction: 'qld' }, { chamber: 'qld_la' }]) {
    const result = await call({ person, ...scope })
    assert.deepEqual(result.rows.map(row => row.description), ['Queensland item'])
    assert.equal(result.citations[0].url, 'https://example.test/qld_la')
  }
  for (const args of [{ person, jurisdiction: 'federal' }, { person, chamber: 'representatives' }, { person: 'Tay Example' }]) {
    assert.deepEqual((await call(args)).rows.map(row => row.description), ['House item'])
  }
  assert.deepEqual((await call({ person, jurisdiction: 'qld', chamber: 'representatives' })).rows, [])
  assert.deepEqual((await call({ person: 'Tay Example', jurisdiction: 'qld' })).rows, [])
})

test('minister filters join pay IDs to person IDs and reject conflicting names, parliaments and shadows', async () => {
  const call = fixture({
    11: register('Samuel Sample', 'house', 'Linked by person ID'),
    12: register('Sam Sample', 'house', 'Namesake with a different ID'),
    13: register('Robin Example', 'senate', 'Shadow'),
    aph_14: register('Alex Example', 'senate', 'Linked by APH ID'),
    'n-sam-sample': register('Sam Sample', 'qld_la', 'Queensland namesake'),
  }, { 'samuel sample': '11', 'robin example': '13' }, {
    current: [
      { id: '12', name: 'Sam Sample', chamber: 'representatives', post: 'Minister for Fixtures' },
      { id: 'P3', name: 'Robin Example', chamber: 'senate', post: 'Shadow Minister for Fixtures' },
      { id: '14', name: 'Alex Example', chamber: 'senate', post: 'Assistant Minister for Tests' },
    ],
    people: { 12: { pid: '11' }, P3: { pid: '13' } },
  })
  const ministers = await call({ ministers: true })
  assert.deepEqual(ministers.rows.map(r => r.first[0].description), ['Linked by APH ID', 'Linked by person ID'])
  assert.deepEqual((await call({ ministers: true, jurisdiction: 'qld' })).rows, [])
  assert.deepEqual((await call({ ministers: true, person: 'Robin Example' })).rows, [])
  assert.deepEqual((await call({ ministers: true, person: 'Sam Sample', jurisdiction: 'qld' })).rows, [])
})

test('a unique current pay identity can resolve a different registered given name', async () => {
  const call = fixture({ 1: register('Samuel Sample', 'house', 'House item') }, { 'samuel sample': '1' }, {
    current: [{ id: 'M1', name: 'Sam Sample', chamber: 'representatives', post: 'Treasurer' }],
    people: { M1: { pid: '1' } },
  })
  for (const args of [{ person: 'Sam Sample' }, { person: 'Sam Sample', ministers: true }, { person: 'Samuel Sample' }]) {
    assert.deepEqual((await call(args)).rows.map(r => r.description), ['House item'])
  }
  assert.deepEqual((await call({ person: 'Sam Sample', chamber: 'senate' })).rows, [])
  assert.deepEqual((await call({ person: 'Sam Sample', jurisdiction: 'qld' })).rows, [])
})

test('unresolved identifiers and ambiguous legacy names cannot confer minister status', async () => {
  const call = fixture({
    11: register('Sam Sample', 'house', 'First namesake'),
    12: register('Sam Sample', 'house', 'Second namesake'),
    13: register('Robin Example', 'senate', 'Conflicting chamber'),
    15: register('Pat Example', 'house', 'No stable identifiers'),
    14: register('Alex Example', 'senate', 'Unlinked pay ID'),
  }, {}, {
    current: [
      { name: 'Sam Sample', chamber: 'representatives', post: 'Minister for Fixtures' },
      { name: 'Pat Example', chamber: 'representatives', post: 'Minister for Tests' },
      { id: 'P3', name: 'Rob Example', chamber: 'representatives', post: 'Treasurer' },
      { id: 'P4', name: 'Alex Example', chamber: 'senate', post: 'Assistant Minister for Tests' },
    ],
    people: { P3: { pid: '13' } },
  })
  assert.deepEqual((await call({ ministers: true })).rows, [])
  assert.deepEqual((await call({ person: 'Rob Example' })).rows, [])
})
