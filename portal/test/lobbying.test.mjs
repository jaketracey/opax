import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lobbyingEntry, lobbyingText } from '../public/lobbying.js'

const mixed = { firm: 'Example', jurisdiction: 'Federal, QLD', registered: '2019-01-01', ceased: false }
const text = (row, scope) => lobbyingText(lobbyingEntry(row, scope), day => day)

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
