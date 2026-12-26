// OPAX_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node test/wordsdollars-browser.mjs
// Local assets only. A small two-party matrix misses the narrow-phone grid overflow.
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { chromium } = await import(process.env.OPAX_PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ headless: true, executablePath: process.env.OPAX_BROWSER_EXECUTABLE || undefined })
const assets = fileURLToPath(new URL('../public', import.meta.url))
const parties = ['Labor', 'Independent', 'Australian Democrats', 'Libertarian Party']
const cells = Object.fromEntries(parties.map((name, index) => [name, 12 - index]))
const matrix = { parties, cells: { gambling: cells }, totals: { gambling: 42 } }
try {
  for (const width of [320, 360, 390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 760 }, reducedMotion: 'reduce',
      isMobile: width < 500, hasTouch: width < 500, serviceWorkers: 'block',
    })
    await page.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== 'https://opax.test' || req.method() !== 'GET') return route.abort()
      if (url.pathname === '/api/matrix') return route.fulfill({ json: matrix })
      const path = assets + (url.pathname === '/explore' ? '/index.html' : url.pathname)
      return statSync(path, { throwIfNoEntry: false })?.isFile()
        ? route.fulfill({ path }) : route.fulfill({ status: 404, body: '' })
    })
    await page.goto('https://opax.test/explore?game=wd')
    const dialog = page.locator('#dialog-wd[open]')
    await dialog.locator('.wd-chip').filter({ hasText: 'Independent' }).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const metrics = await dialog.evaluate(host => {
      const root = host.querySelector('.wd-root').getBoundingClientRect()
      const marks = [...host.querySelectorAll('.wd-track, .wd-term, .wd-val, .wd-chip, .wd-chip .ui-party, .wd-lead, .wd-jump select, .wd-jump button')]
      const clipped = marks.filter(el => {
        const r = el.getBoundingClientRect()
        return r.left < root.left - 1 || r.right > root.right + 1 || el.scrollWidth > el.clientWidth + 1
      })
      return {
        overflow: host.scrollWidth - host.clientWidth,
        clipped: clipped.map(el => el.className),
        minTrack: Math.min(...[...host.querySelectorAll('.wd-track')].map(el => el.clientWidth)),
      }
    })
    assert.equal(metrics.overflow, 0, width + 'px dialog')
    assert.deepEqual(metrics.clipped, [], width + 'px chart')
    assert.ok(metrics.minTrack >= 40, width + 'px bar tracks')
    await dialog.locator('.wd-jump select').selectOption({ label: 'Media & communications' })
    await dialog.locator('.wd-jump button').press('Enter')
    assert.equal(await dialog.locator('.wd-topic a:focus').innerText(), 'Media & communications')
    await page.close()
    console.log(width + 'px chart and industry jump passed')
  }
} finally {
  await browser.close()
}
