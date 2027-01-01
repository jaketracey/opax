import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { workerFetch } from './helpers/worker-fetch.mjs'

const qld = 'https://statements.qld.gov.au/statements/106695'

test('government records link to their originals in the HTML served before scripts run', async t => {
  const previous = { fetch: globalThis.fetch, caches: globalThis.caches }
  t.after(() => Object.assign(globalThis, previous))
  globalThis.caches = { default: { async match() {}, async put() {} } }
  const env = { ARAG_ZONE: 'fixture', ARAG_KB_ID: 'test', ARAG_KB_TOKEN: 'fixture', CACHE_EPOCH: 'fixture' }
  async function render(slug, source, url, summary, { speaker, ...metadata } = {}) {
    globalThis.fetch = async req => {
      const upstream = new URL(req)
      assert.equal(upstream.hostname, 'fixture.rag.progress.cloud')
      assert.ok(upstream.pathname.endsWith('/slug/' + slug))
      return Response.json({
        slug, title: 'Announcement', origin: { url, collaborators: speaker ? [speaker] : [] },
        usermetadata: { classifications: [{ labelset: 'kind', label: 'press_release' }, { labelset: 'source', label: source }] },
        extra: { metadata: { headline: 'Announcement', date: '2026-12-29', ...metadata } },
        data: { texts: { 'da-summary-t-body': { value: { body: summary } } } },
      })
    }
    const response = await workerFetch('/doc/' + slug, env)
    assert.equal(response.status, 200)
    const section = JSDOM.fragment(await response.text()).querySelector('#prerender')
    assert.equal(section.querySelector('h1').textContent, 'Announcement')
    return section
  }

  for (const [slug, source, url, publisher] of [
    ['press-qld-106695', 'qld', qld, 'Queensland Government'],
    ['press-pmt-47818', 'pmtranscripts', 'https://pmtranscripts.pmc.gov.au/release/transcript-47818', 'PM Transcripts'],
    ['press-vic-statement-premier-1', 'vic', 'https://www.premier.vic.gov.au/statement-premier-1', 'Premier of Victoria'],
    ['press-nsw-134989', 'nsw', 'https://www.nsw.gov.au/ministerial-releases/example?one=1&two=2', 'NSW Government'],
    ['press-tre-79191', 'treasury', 'https://ministers.treasury.gov.au/ministers/example/media-releases/example', 'Treasury'],
  ]) {
    const section = await render(slug, source, url, 'A short summary.')
    const link = section.querySelector('.answer-notice + p a')
    assert.equal(link?.getAttribute('href'), url, slug)
    assert.ok(link.textContent.includes(publisher))
    assert.equal(section.querySelectorAll('a').length, 1)
  }
  // Two identically headed statements are distinguished by their publication days.
  for (const [id, day] of [['0', '18'], ['1', '28']]) {
    const slug = 'press-vic-statement-premier-' + id
    const url = 'https://www.premier.vic.gov.au/statement-premier-' + id
    const section = await render(slug, 'vic', url, 'A short summary.', {
      speaker: 'Jess Wilson', role: 'Premier', date: '2026-12-' + day,
    })
    const notice = section.querySelector('.answer-notice')
    assert.equal(notice.previousElementSibling.textContent, 'A short summary.')
    assert.ok(notice.nextElementSibling.textContent.includes('Published ' + day + ' December 2026 · Jess Wilson · Premier'))
    assert.equal(notice.nextElementSibling.querySelector('a').href, url)
  }
  const unnamed = await render('press-vic-celebrate-new-year-safely', 'vic', null, 'A short summary.', {
    date: '2026-12-30', quoted_speakers: [{ name: 'A quoted speaker' }],
  })
  assert.match(unnamed.textContent, /Published 30 December 2026/)
  assert.match(unnamed.textContent, /Original link unavailable/)
  assert.doesNotMatch(unnamed.textContent, /A quoted speaker|undefined|null/)
  assert.equal(unnamed.querySelector('a'), null)
  const office = await render('press-qld-106695', 'qld', qld, 'A short summary.', {
    role: 'Minister for <Transport> & Roads', date: null,
  })
  assert.match(office.textContent, /Minister for <Transport> & Roads/)
  assert.doesNotMatch(office.textContent, /Published|undefined|null/)
  assert.equal(office.querySelector('transport'), null)

  const roles = 'The Premier; Deputy Premier; Minister for Western Sydney'
  const joint = await render('press-nsw-134989', 'nsw', null, 'A short summary.', {
    speaker: 'Chris Minns', role: roles,
  })
  assert.ok(joint.textContent.includes('Chris Minns · Portfolios on this release — ' + roles))

  const plain = await render('press-qld-106695', 'qld', qld)
  assert.equal(plain.querySelector('a').getAttribute('href'), qld)
  assert.equal(plain.querySelector('.answer-notice'), null)
  assert.equal(plain.textContent.match(/29 December 2026/g)?.length, 1)

  for (const invalid of [
    null, '/doc/something', 'javascript:alert(1)', 'http://statements.qld.gov.au/statements/106695',
    'https://statements.qld.gov.au.example.org/statements/106695', 'https://example.org@statements.qld.gov.au/statements/106695',
    'https://statements.qld.gov.au/statements/106694', 'https://www.premier.vic.gov.au/statement-premier-1',
  ]) {
    const section = await render('press-qld-106695', 'qld', invalid, 'A short summary.')
    assert.ok(section.querySelector('.answer-notice'))
    assert.equal(section.querySelector('a'), null)
  }
})
