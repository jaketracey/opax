// A cold /ask?q= address waits for the reader; everything from inside the site
// asks at once. The real page in a real browser, with a stand-in /api/ask that
// asks for the check, and the real Turnstile widget on Cloudflare's always-pass
// test site key: this run needs challenges.cloudflare.com, and nothing else
// leaves the machine. Not part of `npm test`.
//   OPAX_PLAYWRIGHT_MODULE=<path to playwright> node test/ask-direct-landing-browser.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const { chromium } = await import(process.env.OPAX_PLAYWRIGHT_MODULE || 'playwright');
const SITE_KEY = '1x00000000000000000000AA';
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = resolve(publicDir, path === '/' ? 'home.html' : ['/ask', '/about', '/chat'].includes(path) ? 'index.html' : '.' + path);
    if (!file.startsWith(publicDir)) { res.writeHead(403); res.end(); return; }
    const bytes = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(bytes);
  } catch { res.writeHead(404); res.end('missing'); }
});
await new Promise((r) => server.listen(0, 'localhost', r));
const origin = 'http://localhost:' + server.address().port;
const browser = await chromium.launch({ headless: true, executablePath: process.env.OPAX_BROWSER_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const payload = { answer: 'A stand-in answer from the local run.', citations: [], sources: [] };
const results = [];

async function visit() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const asks = [], external = [], errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('recordAskEvent', (d) => { page.__events.push(d); });
  page.__events = [];
  await page.addInitScript(() => {
    addEventListener('opax:analytics', (e) => window.recordAskEvent(e.detail));
    window.__cls = 0;
    try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no CLS */ }
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'challenges.cloudflare.com') { external.push(url.pathname); return route.continue(); }
    if (url.origin !== origin) return route.abort('blockedbyclient');
    if (url.pathname === '/api/ask') {
      const headers = request.headers();
      const token = headers['x-opax-turnstile'], pass = headers['x-opax-ask-pass'];
      asks.push({ token: !!token, pass: !!pass });
      if (!token && !pass) return route.fulfill({ status: 403, headers: { 'x-opax-ask-check': SITE_KEY, 'access-control-expose-headers': 'x-opax-ask-check' }, json: { error: 'Please reload the page to ask a question.' } });
      const body = 'event: status\ndata: {"phase":"searching"}\n\nevent: done\ndata: ' + JSON.stringify(payload) + '\n\n';
      return route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'x-opax-ask-pass': 'local-pass' }, body });
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/community/') || url.pathname.startsWith('/ingest')) return route.fulfill({ status: 200, json: { account: null, user: null, enabled: false, items: [], chats: [], questions: [] } });
    return route.continue();
  });
  const names = () => page.__events.map((e) => e.event).filter((n) => n.startsWith('opax_ask'));
  const event = (name) => page.__events.find((e) => e.event === name)?.properties;
  const answered = () => page.locator('#ask-answer').filter({ hasText: 'A stand-in answer' }).waitFor({ timeout: 45000 });
  return { context, page, asks, external, errors, names, event, answered };
}
const check = (name, facts) => { results.push({ name, ...facts }); console.log('ok  ' + name + '  ' + JSON.stringify(facts)); };
const Q = 'Who funds the Labor Party?';

try {
  // 1. A cold address waits; nothing is asked and no check starts. A reload nobody touched still waits. A tap runs it.
  {
    const v = await visit();
    await v.page.goto(`${origin}/ask?q=${encodeURIComponent(Q)}`, { waitUntil: 'networkidle' });
    await v.page.waitForTimeout(3000);
    assert.equal(await v.page.locator('#ask-input').inputValue(), Q);
    assert.deepEqual(v.asks, []);
    assert.deepEqual(v.external, []);
    assert.deepEqual(v.names(), ['opax_ask_direct_shown']);
    assert.equal(v.event('opax_ask_direct_shown').interacted, false);
    assert.equal(await v.page.locator('#ask-result').isHidden(), true);
    const status = await v.page.locator('#ask-status').evaluate((el) => ({ text: el.textContent, hidden: el.classList.contains('visually-hidden') }));
    assert.deepEqual(status, { text: 'Your question is ready. Press Ask the record to run it.', hidden: true });
    const focused = await v.page.evaluate(() => document.activeElement?.id);
    const cls = await v.page.evaluate(() => window.__cls);
    await v.page.reload({ waitUntil: 'networkidle' });
    await v.page.waitForTimeout(1500);
    assert.deepEqual(v.asks, [], 'an untouched reload still waits');
    await v.page.locator('#ask-submit').click();
    await v.answered();
    const started = v.event('opax_ask_started');
    assert.deepEqual([started.trigger, started.interacted], ['direct', true]);
    assert.deepEqual(v.asks, [{ token: false, pass: false }, { token: true, pass: false }]);
    assert.ok(v.external.some((p) => p.includes('/turnstile/')), 'the real widget loaded after the tap');
    assert.ok(v.names().includes('opax_ask_check_passed') && v.names().includes('opax_ask_completed'));
    assert.deepEqual(v.errors, []);
    check('cold address waits, a tap runs', { cls, focused, events: v.names(), asks: v.asks.length });

    // 2. Inside the app from here: a link to another question asks at once; back asks the earlier one at once.
    v.asks.length = 0;
    await v.page.evaluate(() => goRoute('/ask?q=' + encodeURIComponent('A second question?')));
    await v.page.waitForTimeout(1500);
    assert.equal(v.asks.length, 1, 'an in-app link asks at once');
    await v.page.goBack();
    await v.page.waitForTimeout(1500);
    assert.equal(v.asks.length, 2, 'back within the session asks at once');
    check('in-app link and back ask at once', { asks: v.asks.length });
    await v.context.close();
  }
  // 3. The home page's box asks at once.
  {
    const v = await visit();
    await v.page.goto(origin + '/', { waitUntil: 'networkidle' });
    await v.page.locator('#hp-ask-open').click();
    await v.page.locator('#hp-question').fill(Q);
    await v.page.locator('#hp-ask form button').click();
    await v.page.waitForURL(/\/ask\?q=/);
    await v.answered();
    const started = v.event('opax_ask_started');
    assert.deepEqual([started.trigger, started.interacted], ['home', true]);
    assert.ok(!v.names().includes('opax_ask_direct_shown'));
    check('home box asks at once', { events: v.names(), asks: v.asks.length });
    await v.context.close();
  }
  // 4. A home sample question asks at once.
  {
    const v = await visit();
    await v.page.goto(origin + '/', { waitUntil: 'networkidle' });
    await v.page.locator('#hp-ask-open').click();
    await v.page.locator('.hp-examples a').first().click();
    await v.page.waitForURL(/\/ask\?q=/);
    await v.answered();
    assert.equal(v.event('opax_ask_started').trigger, 'home');
    check('home sample question asks at once', { events: v.names() });
    await v.context.close();
  }
  // 5. draft=1 never asks and is not a waiting landing.
  {
    const v = await visit();
    await v.page.goto(`${origin}/ask?q=${encodeURIComponent(Q)}&draft=1`, { waitUntil: 'networkidle' });
    await v.page.waitForTimeout(2000);
    assert.deepEqual(v.asks, []);
    assert.deepEqual(v.names(), []);
    check('draft=1 neither asks nor counts as waiting', {});
    await v.context.close();
  }
  // 6. A cold address in a tab used before (typed address, no referrer) waits; then a reload of the answered question asks at once.
  {
    const v = await visit();
    await v.page.goto(`${origin}/ask?q=${encodeURIComponent(Q)}`, { waitUntil: 'networkidle' });
    await v.page.locator('#ask-input').press('Enter');
    await v.answered();
    assert.equal(v.event('opax_ask_started').trigger, 'direct');
    v.asks.length = 0; v.page.__events.length = 0;
    await v.page.reload({ waitUntil: 'networkidle' });
    await v.answered();
    const started = v.event('opax_ask_started');
    assert.deepEqual([started.trigger, started.interacted], ['link', true]);
    check('Enter runs a waiting question; a reload of an answered question asks at once', { asks: v.asks.length });
    await v.context.close();
  }
  console.log('\nask-direct-landing-browser: ' + results.length + ' scenarios passed');
} finally {
  await browser.close();
  server.close();
}
