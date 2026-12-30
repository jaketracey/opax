import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import ts from 'typescript'
import { sourceLineHTML } from '../public/labels.js'
import { shortDate } from '../public/format.js'
import { lobbyingEntry, lobbyingText, lobbyingSources } from '../public/lobbying.js'

const mixed = { firm: 'Example', jurisdiction: 'Federal, QLD', registered: '2019-01-01', ceased: false }
const text = (row, scope) => lobbyingText(lobbyingEntry(row, scope), day => day)

test('a diary links each meeting to its own page and labels the snapshot separately', async () => {
  const app = ts.createSourceFile('app.js', readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  const code = app.statements.filter(n => ts.isFunctionDeclaration(n) &&
    ['renderPersonDiary', 'reportSourceLink', 'safeUrl', 'esc'].includes(n.name?.text)).map(n => n.getText(app)).join('\n')
  const document = new JSDOM('<main></main>').window.document
  const source = 'https://cabinet.qld.gov.au/example/august.pdf#page=2'
  const latest = 'https://cabinet.qld.gov.au/example/september.pdf'
  const minister = { name: 'Example', jurisdiction: 'qld', page: null, latest_pdf: latest, recent: [
    { org: 'First', date: '2026-08-13', source_url: source },
    { org: 'Second', date: '2026-08-12' },
    { org: 'Third', date: '2026-08-11', source_url: 'javascript:alert(1)' },
  ] }
  const render = runInNewContext(code + '\nrenderPersonDiary', {
    currentSubjectKey: 'fixture', $: id => document.getElementById(id), normName: s => s.toLowerCase(),
    sourceLineHTML, fmtDate: shortDate, tile: () => '', loadProfileMoney: async () => null, donorViewReady: null,
    accessPromise: Promise.resolve({ meta: { generated: '2026-11-11T03:10:50Z' }, ministers: { example: minister } }),
  })
  const main = document.querySelector('main')
  await render('Example', main, ['Federal'])
  assert.equal(main.querySelector('#subject-diary'), null)
  await render('Example', main, ['QLD'])
  const links = main.querySelectorAll('.subject-list a')
  assert.equal(links.length, 1)
  assert.equal(links[0].href, source)
  assert.match(links[0].textContent, /PDF, page 2/)
  assert.equal(main.querySelector('details a').href, latest)
  assert.match(main.querySelector('details').textContent, /OPAX snapshot 11 Nov 2026/)
  assert.match(main.querySelector('details a').textContent, /in this snapshot/)
})

test('publisher directories cover the evidence shown and distinguish the two Queensland lists', () => {
  const list = lobbyingEntry({ firm: '(unlinked: QLD client list)', jurisdiction: 'QLD' })
  const contact = lobbyingEntry(mixed, 'qld')
  const sources = lobbyingSources([lobbyingEntry(mixed), contact, list, list])
  assert.deepEqual(sources.map(s => s.href).sort(), [
    'https://lobbyists.ag.gov.au/register',
    'https://lobbyists.integrity.qld.gov.au/Lobbying-Register/Search-clients/',
    'https://lobbyists.integrity.qld.gov.au/Lobbying-Register/Search-lobbying-activity/',
  ])
  assert.deepEqual(lobbyingSources([list]).map(s => s.label), ['Queensland client list'])
  assert.deepEqual(lobbyingSources([contact]).map(s => s.label), ['Queensland contact log'])
  assert.deepEqual(lobbyingSources([]), [])
  const states = lobbyingEntry({ firm: 'Example', jurisdiction: 'NSW, VIC, SA, WA, unknown' })
  assert.deepEqual(lobbyingSources([states]).map(s => new URL(s.href).hostname).sort(), [
    'lobbyists.elections.nsw.gov.au', 'www.lobbyists.sa.gov.au', 'www.lobbyists.vic.gov.au', 'www.lobbyists.wa.gov.au',
  ])
})

test('a legacy mixed date belongs to neither register nor contact log until the source is known', () => {
  assert.equal(text(mixed), 'Federal client register. Queensland contact log')
  assert.equal(text(mixed, 'QLD'), 'Queensland contact log')
  assert.equal(text(mixed, 'Federal'), 'Federal client register')
  assert.equal(lobbyingEntry(mixed).status, 'unknown')
  assert.equal(text({ ...mixed, jurisdiction: 'QLD' }), 'Queensland contact log · First logged contact 2019-01-01')
  assert.equal(text({ ...mixed, jurisdiction: 'QLD', firm: '(unlinked: QLD client list)' }), 'Queensland client list · No firm named')
})

test('separate evidence restores dates and cessation only within the relevant source', () => {
  const row = { ...mixed, evidence: [
    { jurisdiction: 'Federal', basis: 'register', registered: '2022-03-01', status: 'ceased' },
    { jurisdiction: 'QLD', basis: 'contact_log', first_contact: '2019-01-01', status: 'unknown' },
  ] }
  assert.equal(text(row), 'Federal client register · First listed 2022-03-01 · Ceased. Queensland contact log · First logged contact 2019-01-01')
  assert.equal(lobbyingEntry(row, 'QLD').status, 'unknown')
  assert.equal(lobbyingEntry(row, 'Federal').firstContact, null)
  assert.equal(lobbyingEntry(row, 'Federal').status, 'ceased')
})
