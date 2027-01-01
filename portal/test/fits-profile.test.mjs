import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { shortDate } from '../public/format.js'

const app = ts.createSourceFile('app.js', readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
const code = app.statements.filter(n => ts.isFunctionDeclaration(n) &&
  ['fitsInfoRow', 'normName', 'safeUrl', 'esc'].includes(n.name?.text)).map(n => n.getText(app)).join('\n')
const render = runInNewContext(code + '\nfitsInfoRow', { fmtDate: shortDate })
const meta = { register_loaded: '2026-10-17T20:18:20Z', generated: '2026-10-18T02:09:17Z' }
const entry = { principal: 'Research & Trade', from: '2024-03-06', status: 'current', url: 'https://example.org/Profile/1' }
const past = { ...entry, status: 'ceased', to: '2023-12-31' }

test('person and donor profiles date current status to the source load, even if exported later', () => {
  for (const bucket of ['people', 'by_entity']) {
    const [label, html] = render({ meta, [bucket]: { example: [entry, past] } }, bucket, 'Example')
    assert.equal(label, 'Foreign influence')
    assert.ok(html.includes('snapshot loaded 17 Oct 2026 (UTC). Registered at that time for <b>Research &amp; Trade</b>'))
    assert.match(html, /1 earlier registration had ceased/)
    assert.doesNotMatch(html, /18 Oct 2026/)
    assert.ok(html.includes('href="' + entry.url + '"'))
  }
})

test('ceased registrations keep retrospective filing and cessation separate', () => {
  const [, html] = render({ meta, by_entity: { example: [past] } }, 'by_entity', 'Example Ltd')
  assert.match(html, /17 Oct 2026 \(UTC\).*registered retrospectively in 2024, ceased in 2023/)
  assert.match(html, /All registrations had ceased/)
  assert.doesNotMatch(html, /2024–2023|Registered at that time/)
})

test('a missing load date stays unknown and an unmatched profile has no row', () => {
  const fits = { meta: { generated: meta.generated }, people: { example: [{ ...entry, url: 'javascript:alert(1)' }] } }
  const [, html] = render(fits, 'people', 'Example')
  assert.match(html, /snapshot \(load date unavailable\)/)
  assert.doesNotMatch(html, /18 Oct 2026|href=/)
  assert.equal(render(fits, 'people', 'Absent'), null)
})

test('a shared name does not combine statuses from distinct register profiles', () => {
  const other = { ...past, url: 'https://example.org/Profile/2' }
  const [, html] = render({ meta, by_entity: { example: [entry, past, other] } }, 'by_entity', 'Example')
  assert.match(html, /2 register profiles match this name/)
  assert.doesNotMatch(html, /Registered at that time|had ceased/)
  assert.deepEqual(Array.from(html.matchAll(/href="([^"]+)"/g), m => m[1]), [entry.url, other.url])
})

test('the donor source sheet stacks facts on phones so long labels leave room for registration text', () => {
  // Donors share the party layout. A max-content first column can leave the value zero pixels wide.
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')
  assert.match(css, /@media \(max-width: 700px\) \{[^@]*\.subject-party \.subject-head \.ui-sheet-facts[^{]*\{\s*grid-template-columns: minmax\(0, 1fr\)/)
})
