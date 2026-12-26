import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html = readFileSync(new URL('../public/map.html', import.meta.url), 'utf8')
const source = readFileSync(new URL('../public/map-page.js', import.meta.url), 'utf8')

test('standalone map starts through a same-origin module allowed by the CSP', () => {
  // Content-stamped by scripts/stamp_assets.mjs, so _headers can serve the module immutable.
  assert.match(html, /<script type="module" src="\/map-page\.js\?v=[0-9a-f]{10}"><\/script>/)
  assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/)
})

async function boot({ search = '', importError, mountError, dataError, importGate, dataGate, started = [] } = {}) {
  const calls = []
  const reads = []
  const graph = {nodes: [], edges: []}
  const host = { replaceChildren() { this.cleared = true }, append(node) { this.error = node } }
  const status = { remove() { this.removed = true } }
  const location = { search }
  const links = { 'map-return': {}, 'map-list': {} }
  const description = {}
  const load = async () => {
    started.push('renderer')
    if (importGate) await importGate
    if (importError) throw importError
    return { mountMoneyMap: async (...args) => { calls.push(args); if (mountError) throw mountError } }
  }
  await runInNewContext(`(async () => {${source.replace(/import\('[^']+'\)/, 'load()')}})()`, {
    load, URLSearchParams, location, console: { error() {}, log() {} },
    fetch: async (path, init) => {
      started.push('data'); reads.push({path, cache: init?.cache})
      if (dataGate) await dataGate
      return {ok: !dataError, json: async () => graph}
    },
    document: {
      getElementById: id => id === 'map' ? host : links[id] || status,
      querySelector: () => description,
      createElement: () => ({ setAttribute(key, value) { this[key] = value } }),
    },
  })
  return { calls, host, status, description, reads, graph, links, location }
}

test('the standalone map has text exits and keeps the jurisdiction even when rendering fails', async () => {
  assert.match(html, /id="map-return" href="\/money">Back to Money<\/a>/)
  assert.match(html, /id="map-list" href="\/money\/receipts">Receipts list<\/a>/)
  const { links } = await boot({ search: '?jur=vic&focus=party:Labor&chrome=mini', importError: new Error('offline') })
  assert.equal(links['map-return'].href, '/money?jur=vic&focus=party%3ALabor')
  assert.equal(links['map-list'].href, '/money/receipts?jur=vic')
  const invalid = await boot({ search: '?jur=constructor' })
  assert.equal(invalid.links['map-return'].href, '/money')
  assert.equal(invalid.reads[0].path, '/graph/money.json')
})

test('Back to Money follows the active receipt measure, filters and selected node', async () => {
  const { calls, links, location } = await boot({ search: '?receipt=donations&from=2015&focus=party:Labor' })
  const back = links['map-return']
  assert.equal(back.href, '/money?from=2015&receipt=donations&focus=party%3ALabor')
  const { onViewChange, onSelect } = calls[0][2]
  location.search = '?from=2020&to=2024&cpi=1&receipt=donations&industry=health&focus=party:Labor&ignored=x'
  onViewChange()
  assert.equal(back.href, '/money?from=2020&to=2024&cpi=1&receipt=donations&industry=health&focus=party%3ALabor')
  onSelect({ id: 'party:Greens' })
  location.search = '?q=hospitals&focus=party:Labor'
  onViewChange()
  assert.equal(back.href, '/money?q=hospitals&focus=party%3AGreens')
  onSelect(null)
  assert.equal(back.href, '/money?q=hospitals')
})

test('standalone map mounts federal data and preserves focus and chrome options', async () => {
  const { calls, status, reads, graph } = await boot({ search: '?focus=party:Labor&chrome=mini' })
  assert.equal(calls[0][1], graph)
  assert.deepEqual(reads, [{path: '/graph/money.json', cache: 'no-cache'}])
  assert.equal(calls[0][2].focus, 'party:Labor')
  assert.equal(calls[0][2].chrome, 'mini')
  assert.equal(status.removed, true)
})

test('standalone map preserves state jurisdiction data and attribution', async () => {
  const { calls, description, reads, graph } = await boot({ search: '?jur=qld' })
  assert.equal(calls[0][1], graph)
  assert.deepEqual(reads, [{path: '/graph/money.qld.json', cache: 'no-cache'}])
  assert.match(description.textContent, /Electoral Commission of Queensland/)
})

test('the standalone renderer and data downloads overlap', async () => {
  let rendererReady, dataReady
  const importGate = new Promise(resolve => { rendererReady = resolve })
  const dataGate = new Promise(resolve => { dataReady = resolve })
  const started = []
  const pending = boot({importGate, dataGate, started})
  assert.deepEqual(started, ['renderer', 'data'])
  dataReady(); rendererReady()
  const {calls, graph} = await pending
  assert.equal(calls[0][1], graph)
})

for (const failure of ['importError', 'mountError', 'dataError']) {
  test(`${failure} displays a recoverable error instead of leaving the loading screen`, async () => {
    const { host } = await boot({ [failure]: new Error('failed') })
    assert.equal(host.cleared, true)
    assert.equal(host.error.role, 'alert')
    assert.match(host.error.textContent, /reload the page/)
  })
}
