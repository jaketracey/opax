import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import * as attributionHelpers from '../public/speech-attribution.js'

// Exercise the byline written by the reader after it replaces the initial HTML.
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
const escape = app.match(/^function esc\(s\) \{[\s\S]*?^\}/m)[0]
const render = app.slice(app.indexOf('const passage = isSpeech ?'), app.indexOf('const topicSlugs =', app.indexOf('const passage = isSpeech ?')))
function byline(speaker, role, source = 'vic') {
  const node = JSDOM.fragment('<p></p>').firstChild
  runInNewContext(escape + '\n' + render, {
    $: id => { assert.equal(id, 'doc-meta'); return node },
    doc: { speaker, labels: { source }, metadata: { role, quoted_speakers: [{ name: 'Quoted minister' }] } },
    attributionHelpers, isSpeech: false, isBillText: false, isGovernmentRelease: true,
    house: 'Government', recordDate: '30 Dec 2026', origin: null,
  })
  assert.equal(node.children.length, 0)
  return node.textContent.replaceAll('\u00a0', ' ')
}

test('release bylines retain the office and never promote a quoted speaker', () => {
  const tail = 'Government · 30 Dec 2026'
  assert.equal(byline('Jess Wilson', 'Premier'), 'Jess Wilson · Premier · ' + tail)
  assert.equal(byline('Premier', ' Premier '), 'Premier · ' + tail)
  assert.equal(byline('A Person', null), 'A Person · ' + tail)
  assert.equal(byline(null, 'Minister for <Roads> & Transport'), 'Minister for <Roads> & Transport · ' + tail)
  assert.equal(byline(null, null), tail)
})

test('a joint NSW release lists the portfolios separately from the named lead', () => {
  const roles = 'The Premier; Deputy Premier; Minister for Western Sydney'
  assert.equal(byline('Chris Minns', roles, 'nsw'),
    'Chris Minns · Portfolios on this release — ' + roles + ' · Government · 30 Dec 2026')
})
