import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { mountThenVsNow } from '../public/thenvsnow.js'

const settle = () => new Promise(resolve => setImmediate(resolve))
const answer = ({ from, speaker }) => Response.json({
  answer: 'Fixture for ' + speaker,
  sources: [{ title: 'Fixture source', slug: 'fixture-' + from, date: from + '-01-01' }],
})

function mount (t, respond = answer) {
  const dom = new JSDOM('<dialog open><div></div></dialog>', { url: 'https://opax.test/explore' })
  const { document, Event } = dom.window
  const previous = globalThis.document
  globalThis.document = document
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === '/speakers.json') return Response.json([['John Howard', 10], ['Julia Gillard', 5]])
    const body = JSON.parse(init.body)
    requests.push({ body, signal: init.signal })
    return respond(body, requests.length)
  })
  const find = selector => document.querySelector(selector)
  const tool = mountThenVsNow(find('dialog > div'))
  t.after(() => {
    tool.destroy()
    globalThis.document = previous
    dom.window.close()
  })
  const form = find('.tvn-form')
  const question = find('.tvn-question')
  const compare = find('.tvn-compare')
  const gillard = find('.tvn-chips button:nth-child(2)')
  const edit = (field, value, event = 'input') => {
    form.elements[field].value = value
    form.elements[field].dispatchEvent(new Event(event, { bubbles: true }))
  }
  const assertCleared = () => {
    for (const selector of ['.tvn-question', '.tvn-columns', '.tvn-machine', '.tvn-fineprint']) {
      assert.equal(find(selector).hidden, true, selector)
    }
    assert.equal(question.textContent, '')
    assert.equal(find('.tvn-srcs a'), null)
    assert.equal(find('.tvn-panel[aria-label]'), null)
    assert.equal(compare.disabled, false)
    assert.equal(compare.textContent, 'Compare')
  }
  return { document, find, requests, compare, question, gillard, edit, assertCleared }
}

test('An edit before speaker resolution prevents both asks and keeps the new speaker', async t => {
  const { compare, edit, find, requests, assertCleared } = mount(t)
  compare.click()
  edit('speaker', 'Julia Gillard')
  await settle()
  assert.equal(requests.length, 0)
  assert.equal(find('.tvn-speaker').value, 'Julia Gillard')
  assertCleared()
})

test('Compare focuses the question once and leaves the reader at their source as the second period finishes', async t => {
  const second = Promise.withResolvers()
  const { document, find, compare, question, requests } = mount(t, (body, n) => n === 2 ? second.promise : answer(body))
  const scrolls = []
  question.scrollIntoView = options => scrolls.push(options)
  compare.focus()
  compare.click()
  await settle()
  assert.equal(question.hidden, false)
  assert.equal(question.tabIndex, -1)
  assert.equal(document.activeElement, question)
  assert.match(question.textContent, /John Howard/)
  assert.deepEqual(requests.map(({ body }) => [body.from, body.to]), [['1996', '2003'], ['2004', '2007']])
  const link = find('.tvn-srcs a')
  link.focus()
  second.resolve(answer(requests[1].body))
  await settle()
  assert.equal(document.activeElement, link)
  assert.deepEqual(scrolls, [{ block: 'start' }])
  assert.equal(document.querySelectorAll('.tvn-srcs a').length, 2)
})

test('Every example, speaker, topic or year edit removes the previous question, sources and periods', async t => {
  const { find, compare, gillard, edit, assertCleared } = mount(t)
  for (const change of [
    () => gillard.click(),
    () => edit('speaker', 'Different speaker'),
    () => edit('topic', 'agriculture', 'change'),
    () => edit('thenFrom', '1998'),
    () => edit('thenTo', '2002'),
    () => edit('nowFrom', '2005'),
    () => edit('nowTo', '2006'),
  ]) {
    find('.tvn-chips button').click()
    compare.click()
    await settle()
    assert.ok(find('.tvn-srcs a'))
    change()
    assertCleared()
  }
})

test('Changing example during an ask cancels it and a late response cannot overwrite the new comparison', async t => {
  const first = Promise.withResolvers()
  const { document, compare, gillard, question, requests, assertCleared } = mount(t, (body, n) => n === 1 ? first.promise : answer(body))
  compare.click()
  await settle()
  assert.equal(compare.disabled, true)
  gillard.click()
  assert.equal(requests[0].signal.aborted, true)
  assertCleared()
  compare.click()
  await settle()
  first.resolve(answer(requests[0].body))
  await settle()
  assert.deepEqual(requests.map(({ body }) => body.speaker), ['John Howard', 'Julia Gillard', 'Julia Gillard'])
  assert.match(question.textContent, /Julia Gillard/)
  assert.deepEqual([...document.querySelectorAll('.tvn-srcs a')].map(a => a.hash), ['#/doc/fixture-1998', '#/doc/fixture-2010'])
})

test('Editing a year while the second period is loading clears both periods and prevents retries', async t => {
  const second = Promise.withResolvers()
  const { compare, find, requests, edit, assertCleared } = mount(t, (body, n) => n === 2 ? second.promise : answer(body))
  compare.click()
  await settle()
  assert.ok(find('.tvn-srcs a'))
  edit('nowFrom', '2006')
  assert.equal(requests[1].signal.aborted, true)
  second.reject(new Error('late network failure'))
  await settle()
  assertCleared()
  assert.equal(requests.length, 2)
})
