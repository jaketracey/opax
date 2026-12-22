// What the Ask events say: how a question came to be asked, whether the reader
// had touched the page, the Turnstile check around it, and why one failed.
// The functions are run as written in public/app.js, against a stand-in page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { cleanEvent, askLikelyBot, likelyBot, beforeSend, automationReason, whenMeasurable } from '../analytics/privacy.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const between = (from, to) => {
  const a = app.indexOf(from), b = app.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `app.js no longer has: ${from}`);
  return app.slice(a, b);
};
const CODE = [
  between('function trackOutcome(', '// --- shared state'),
  readFileSync(new URL('../public/ask-fetch.js', import.meta.url), 'utf8').split('export {')[0],
  between("/** The day's question limit", '/** How long a page waits for an aggregate count'),
  between('async function readAskStream(', '/**\n * The tail of a half-arrived answer'),
  'globalThis.askRecord = askRecord; globalThis.ASK_CHECK_WAIT_MS = ASK_CHECK_WAIT_MS; globalThis.askArrivalTrigger = askArrivalTrigger; globalThis.askArrival = askArrival; globalThis.askWaitsForTap = askWaitsForTap; globalThis.askErrorSentence = askErrorSentence;',
].join('\n');

const headers = (map = {}) => ({ get: (name) => map[name.toLowerCase()] ?? null });
const json = (status, data, extra = {}) => ({ status, ok: status >= 200 && status < 300, headers: headers({ 'content-type': 'application/json', ...extra }), json: async () => data });
const challenge = () => json(403, { error: 'Please reload the page to ask a question.' }, { 'x-opax-ask-check': 'site-key' });
const answer = () => json(200, { answer: 'An answer.', sources: [{}, {}] });
const stream = (text) => ({
  status: 200, ok: true, headers: headers({ 'content-type': 'text/event-stream' }),
  body: { getReader: () => { let sent = false; return { read: async () => (sent ? { done: true } : (sent = true, { done: false, value: new TextEncoder().encode(text) })) }; } },
});
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

/** A page with a fetch that answers from `responses` in turn, timers the test fires by hand, and a Turnstile whose callbacks the test calls. */
function page(responses, { session = null, referrer = '', navigation = 'navigate', turnstile = true } = {}) {
  const events = [], listeners = new Map(), timers = new Map(), requests = [], widgets = [], removed = [], scripts = [];
  const stored = new Map(Object.entries(session || {}));
  let nextTimer = 1;
  const context = {
    URL, TextDecoder, DOMException, Promise, Error, TypeError, Object, Math,
    performance: { now: () => 0, getEntriesByType: () => [{ type: navigation }] },
    sessionStorage: session === null ? undefined : { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) },
    location: { origin: 'https://opax.com.au', pathname: '/ask', href: 'https://opax.com.au/ask?q=private' },
    growthModules: null,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    addEventListener: (type, handler) => listeners.set(type, [...(listeners.get(type) || []), handler]),
    dispatchEvent: (event) => { if (event.type === 'opax:analytics') events.push(event.detail); },
    setTimeout: (f, ms) => { timers.set(nextTimer, { f, ms }); return nextTimer++; },
    clearTimeout: (id) => { timers.delete(id); },
    fetch: async (path, init) => {
      requests.push({ path, headers: init.headers || {} });
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return typeof next === 'function' ? next() : next;
    },
    document: {
      referrer,
      getElementById: () => ({ appendChild() {} }),
      createElement: () => ({ style: {}, setAttribute() {}, remove() {}, appendChild() {} }),
      body: { appendChild() {} }, head: { appendChild: (node) => scripts.push(node) },
    },
  };
  const widget = { render: (_slot, options) => { widgets.push(options); return widgets.length; }, remove: (id) => removed.push(id) };
  context.window = turnstile ? { turnstile: widget } : {};
  runInNewContext(CODE, context);
  return {
    events, requests, widgets, removed, timers, scripts, stored,
    arrival: () => context.askArrivalTrigger(), landed: { ...context.askArrival }, waits: (state) => context.askWaitsForTap(state), sentence: (err) => context.askErrorSentence(err),
    loadTurnstile: () => { context.window.turnstile = widget; },
    ask: (trigger, signal) => context.askRecord('{"question":"private"}', signal, {}, trigger),
    touch: (type = 'pointerdown') => { for (const handler of listeners.get(type) || []) handler({ type }); },
    fireTimer: () => { const [id, timer] = [...timers][0]; timers.delete(id); timer.f(); return timer.ms; },
    wait: context.ASK_CHECK_WAIT_MS,
  };
}
const named = (events) => events.map((e) => e.event);
const one = (events, name) => events.find((e) => e.event === name)?.properties;

test('a question a link ran on an untouched page says so on every event, and is marked likely_bot', async () => {
  const p = page([answer()]);
  await p.ask('link');
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_completed']);
  assert.deepEqual({ ...one(p.events, 'opax_ask_started') }, { from_section: 'ask', page_type: 'ask', trigger: 'link', interacted: false });
  const done = one(p.events, 'opax_ask_completed');
  assert.deepEqual([done.trigger, done.interacted, done.engaged, done.source_count, done.has_answer], ['link', false, false, 2, true]);
  for (const { event, properties } of p.events) {
    const clean = cleanEvent(event, properties);
    assert.deepEqual([clean.trigger, clean.interacted], ['link', false]);
    assert.equal(askLikelyBot(event, clean), true);
  }
});

test('a press, a key, a touch or a wheel before the question makes it interacted; scroll does not', async () => {
  for (const type of ['pointerdown', 'keydown', 'touchstart', 'wheel']) {
    const p = page([answer()]);
    p.touch(type);
    await p.ask('link');
    const started = one(p.events, 'opax_ask_started');
    assert.equal(started.interacted, true, type);
    assert.equal(askLikelyBot('opax_ask_started', started), false, type);
  }
  const p = page([answer()]);
  p.touch('scroll');
  await p.ask('link');
  assert.equal(one(p.events, 'opax_ask_started').interacted, false);
});

test('a reader who touches the page while the answer is written is engaged, though the Ask stays as it started', async () => {
  let release;
  const held = page([() => new Promise((resolve) => { release = () => resolve(answer()); })]);
  const asking = held.ask('link');
  await settle();
  held.touch('keydown');
  release();
  await asking;
  const done = one(held.events, 'opax_ask_completed');
  assert.deepEqual([done.interacted, done.engaged], [false, true]);
  assert.equal(askLikelyBot('opax_ask_completed', done), true);
});

test('the box, a chip and a follow-up are never marked, touched or not', async () => {
  for (const trigger of ['submit', 'home', 'chip', 'builder', 'followup', 'page', 'retry', 'filter']) {
    const p = page([answer()]);
    await p.ask(trigger);
    const started = cleanEvent('opax_ask_started', one(p.events, 'opax_ask_started'));
    assert.equal(started.trigger, trigger);
    assert.equal(askLikelyBot('opax_ask_started', started), false);
  }
});

test('the check is measured: asked for, then passed with how long it took and whether a challenge showed', async () => {
  const p = page([challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown']);
  assert.equal(p.timers.size, 1);
  p.widgets[0].callback('token-1');
  await asking;
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown', 'opax_ask_check_passed', 'opax_ask_completed']);
  assert.deepEqual(cleanEvent('opax_ask_check_shown', one(p.events, 'opax_ask_check_shown')), { from_section: 'ask', attempt: 1, trigger: 'submit', interacted: false });
  assert.deepEqual(cleanEvent('opax_ask_check_passed', one(p.events, 'opax_ask_check_passed')), { from_section: 'ask', attempt: 1, duration_ms: 0, challenged: false, trigger: 'submit', interacted: false });
  assert.equal(p.requests[1].headers['x-opax-turnstile'], 'token-1');
  assert.equal(p.timers.size, 0, 'the wait is cleared once the check passes');
});

test('a check that never finishes fails the question once, with reason check, and is not run again', async () => {
  const p = page([challenge(), answer()]);
  const asking = p.ask('link');
  await settle();
  assert.equal(p.fireTimer(), p.wait);
  assert.equal(p.wait, 30000);
  await assert.rejects(asking, /The check did not finish/);
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown', 'opax_ask_failed']);
  const failed = cleanEvent('opax_ask_failed', one(p.events, 'opax_ask_failed'));
  assert.deepEqual(failed, { from_section: 'ask', duration_ms: 0, cancelled: false, reason: 'check', challenged: false, trigger: 'link', interacted: false, engaged: false });
  assert.equal(askLikelyBot('opax_ask_failed', failed), true);
  assert.equal(p.requests.length, 1, 'no second request and no synchronous fallback');
  assert.deepEqual(p.removed, [1], 'the abandoned widget is removed');
  // A token arriving after the wait ran out changes nothing.
  p.widgets[0].callback('late');
  await settle();
  assert.equal(p.requests.length, 1);
});

test('a challenge on screen stops the clock: the reader solves it at their own pace', async () => {
  const p = page([challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0]['before-interactive-callback']();
  assert.equal(p.timers.size, 0, 'no wait runs while the challenge is visible');
  p.touch('pointerdown');
  p.widgets[0]['after-interactive-callback']();
  assert.equal(p.timers.size, 1, 'the wait starts again once the challenge has gone');
  p.widgets[0].callback('token-2');
  await asking;
  assert.equal(one(p.events, 'opax_ask_check_passed').challenged, true);
  assert.equal(one(p.events, 'opax_ask_completed').engaged, true);
});

test('a challenge left unsolved is drawn again once; the second time fails with reason check and challenged', async () => {
  const p = page([challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0]['before-interactive-callback']();
  p.widgets[0]['timeout-callback']();
  await settle();
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown'], 'the first timeout is not the end');
  p.widgets[0]['before-interactive-callback']();
  p.widgets[0]['timeout-callback']();
  await assert.rejects(asking, /The check timed out/);
  const failed = one(p.events, 'opax_ask_failed');
  assert.deepEqual([failed.reason, failed.challenged], ['check', true]);
  // Turnstile resets the widget itself straight after this callback, and throws
  // if it has gone: it is removed a moment later, not inside the callback.
  assert.deepEqual(p.removed, [], 'still there when the callback returns');
  assert.equal(p.fireTimer(), 1000);
  assert.deepEqual(p.removed, [1]);
  p.widgets[0].callback('late');
  await settle();
  assert.equal(p.requests.length, 1, 'a token from the held widget asks nothing');
  // Solved on the second drawing, the question is asked.
  const q = page([challenge(), answer()]);
  const again = q.ask('submit');
  await settle();
  q.widgets[0]['timeout-callback']();
  q.widgets[0].callback('token-3');
  await again;
  assert.deepEqual(named(q.events).slice(-2), ['opax_ask_check_passed', 'opax_ask_completed']);
});

test('a token the Worker refuses gets one fresh check, and the answer arrives with no error', async () => {
  const p = page([challenge(), challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0].callback('refused');
  await settle();
  assert.equal(p.widgets.length, 2, 'a second check is run');
  p.widgets[1].callback('accepted');
  const data = await asking;
  assert.equal(data.answer, 'An answer.');
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown', 'opax_ask_check_passed', 'opax_ask_check_shown', 'opax_ask_check_passed', 'opax_ask_completed']);
  assert.deepEqual(p.events.filter((e) => e.event === 'opax_ask_check_passed').map((e) => cleanEvent(e.event, e.properties).attempt), [1, 2]);
  assert.deepEqual(p.requests.map((r) => r.headers['x-opax-turnstile']), [undefined, 'refused', 'accepted']);
});

test('a second refused token is a failed check, not a guard limit, and there is no third check', async () => {
  const p = page([challenge(), challenge(), challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0].callback('refused-1');
  await settle();
  p.widgets[1].callback('refused-2');
  await assert.rejects(asking);
  assert.equal(one(p.events, 'opax_ask_failed').reason, 'check');
  assert.equal(p.requests.length, 3);
  assert.equal(p.widgets.length, 2);
});

test('one error from the widget is not the end: Turnstile retries and a later token asks the question', async () => {
  const p = page([challenge(), answer()]);
  const asking = p.ask('submit');
  await settle();
  assert.equal(p.widgets[0]['error-callback']('300030'), true);
  p.widgets[0]['error-callback']('300030');
  await settle();
  assert.deepEqual(named(p.events), ['opax_ask_started', 'opax_ask_check_shown'], 'no failure yet');
  assert.equal(p.timers.size, 1, 'the one wait keeps running; errors do not restart it');
  p.widgets[0].callback('token-after-retry');
  await asking;
  assert.deepEqual(named(p.events).slice(-2), ['opax_ask_check_passed', 'opax_ask_completed']);
});

test('errors that never clear end with the wait, and an error during a challenge starts the wait again', async () => {
  const p = page([challenge()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0]['error-callback']('110200');
  p.fireTimer();
  await assert.rejects(asking, /The check did not finish/);
  assert.equal(one(p.events, 'opax_ask_failed').reason, 'check');
  const q = page([challenge()]);
  const stuck = q.ask('submit');
  await settle();
  q.widgets[0]['before-interactive-callback']();
  assert.equal(q.timers.size, 0);
  q.widgets[0]['error-callback']('300030');
  assert.equal(q.timers.size, 1);
  q.fireTimer();
  await assert.rejects(stuck);
});

test('two checks at once keep their own widgets', async () => {
  const p = page([challenge(), challenge(), answer()]);
  const first = p.ask('submit'), second = p.ask('followup');
  await settle();
  assert.equal(p.widgets.length, 2);
  p.fireTimer(); // the first check runs out of time
  await assert.rejects(first);
  assert.deepEqual(p.removed, [1], 'only its own widget goes');
  p.widgets[1].callback('token-b');
  await second;
  assert.deepEqual(p.removed, [1, 2]);
});

test('a check script that loads without Turnstile is forgotten, so Try again loads it afresh', async () => {
  const p = page([challenge(), challenge(), answer()], { turnstile: false });
  const first = p.ask('submit');
  await settle();
  assert.equal(p.scripts.length, 1);
  p.scripts[0].onload();
  await assert.rejects(first, /The check could not load/);
  assert.equal(one(p.events, 'opax_ask_failed').reason, 'check');
  const again = p.ask('retry');
  await settle();
  assert.equal(p.scripts.length, 2, 'the script is asked for again');
  p.loadTurnstile();
  p.scripts[1].onload();
  await settle();
  p.widgets[0].callback('token-c');
  await again;
});

test('the failure line has one full stop, whatever the message ends with', () => {
  const p = page([]);
  assert.equal(p.sentence(new Error('The check did not finish. Please try again.')), 'The check did not finish. Please try again.');
  assert.equal(p.sentence(new Error('Request failed (500)')), 'Request failed (500).');
  assert.equal(p.sentence('Something went wrong. '), 'Something went wrong.');
  assert.doesNotMatch(app, /\$\{err\.message \|\| err\}\. The record is still there/);
  assert.equal(app.split('${askErrorSentence(err)} The record is still there').length, 3, 'the Ask page and the conversation both use it');
});

test('every failure carries one fixed reason and never the message', async () => {
  const limit = () => json(429, { error: 'private limit message' }, {});
  const cases = [
    ['guard', [limit()]],
    ['server', [json(500, {}), json(500, {})]],
    ['network', [new TypeError('private network message'), new TypeError('private network message')]],
    ['stream', [stream('event: error\ndata: {"error":"private stream message","final":true}\n\n')]],
    ['other', [new Error('private'), new Error('private')]],
  ];
  for (const [reason, responses] of cases) {
    const p = page(responses);
    await assert.rejects(p.ask('submit'));
    const failed = cleanEvent('opax_ask_failed', one(p.events, 'opax_ask_failed'));
    assert.deepEqual([failed.reason, failed.cancelled], [reason, false], reason);
    assert.ok(!JSON.stringify(failed).includes('private'));
  }
  const p = page([challenge()]);
  const abort = new AbortController();
  const asking = p.ask('submit', abort.signal);
  await settle();
  abort.abort();
  await assert.rejects(asking, { name: 'AbortError' });
  const failed = one(p.events, 'opax_ask_failed');
  assert.deepEqual([failed.reason, failed.cancelled], ['abort', true]);
  assert.equal(p.timers.size, 0);
  assert.deepEqual(p.removed, [1]);
});

test('only fixed words and booleans cross the boundary for the new properties', () => {
  assert.deepEqual(cleanEvent('opax_ask_started', { trigger: 'a private question', interacted: 'yes', page_type: 'ask' }), { page_type: 'ask' });
  assert.deepEqual(cleanEvent('opax_ask_failed', { reason: 'The check did not finish', challenged: 'private', engaged: 1 }), {});
  assert.deepEqual(cleanEvent('opax_ask_check_passed', { duration_ms: 1200, challenged: true, trigger: 'link', interacted: false, token: 'private' }), { duration_ms: 1200, challenged: true, trigger: 'link', interacted: false });
  assert.deepEqual(cleanEvent('opax_ask_check_shown', { trigger: 'submit', interacted: true, sitekey: 'private' }), { trigger: 'submit', interacted: true });
  assert.equal(askLikelyBot('opax_view', { trigger: 'link', interacted: false }), false);
  assert.equal(askLikelyBot('opax_ask_started', { trigger: 'link' }), false, 'an older page that sends no interacted is not marked');
});

test('PostHog sends likely_bot on an untouched link Ask and keeps its other signals', () => {
  const listeners = new Map();
  let options;
  const context = {
    URL, navigator: { userAgent: 'Mozilla/5.0 Chrome/141.0.0.0', languages: ['en-AU'] }, window: { innerWidth: 1280, innerHeight: 720 },
    location: { hostname: 'opax.com.au', href: 'https://opax.com.au/ask?q=private' }, document: { visibilityState: 'visible' },
    addEventListener: (type, handler) => listeners.set(type, handler),
    cleanEvent, beforeSend, automationReason, likelyBot, askLikelyBot, whenMeasurable,
    posthog: { init(_token, o) { options = o; }, capture() {} },
  };
  runInNewContext(readFileSync(new URL('../analytics/index.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, ''), context);
  const send = (event, properties) => options.before_send({ event, properties: { $current_url: 'https://opax.com.au/ask?q=private', ...properties } }).properties;
  for (const event of ['opax_ask_started', 'opax_ask_check_shown', 'opax_ask_failed', 'opax_ask_completed']) {
    const sent = send(event, { trigger: 'link', interacted: false });
    assert.equal(sent.likely_bot, true, event);
    assert.equal(sent.$current_url, 'https://opax.com.au/ask');
  }
  assert.equal(send('opax_ask_started', { trigger: 'link', interacted: true }).likely_bot, false);
  assert.equal(send('opax_ask_started', { trigger: 'submit', interacted: false }).likely_bot, false);
  assert.equal(send('opax_view', {}).likely_bot, false);
});

// --- a question reached from another page of the site ---------------------------

const TOUCHED = { 'opax:touched': '1' };
test('a tab already touched on another page of the site starts interacted; a cold address does not', async () => {
  const cases = [
    ['from the home page', { session: TOUCHED, referrer: 'https://opax.com.au/' }, true],
    ['a reload of an answered question', { session: TOUCHED, navigation: 'reload' }, true],
    ['back to an answered question', { session: TOUCHED, navigation: 'back_forward' }, true],
    ['touched tab, typed address', { session: TOUCHED }, false],
    ['touched tab, another site\'s link', { session: TOUCHED, referrer: 'https://example.com/' }, false],
    ['same-site referrer, tab never touched', { session: {}, referrer: 'https://opax.com.au/' }, false],
    ['a reload nobody touched', { session: {}, navigation: 'reload' }, false],
    ['no storage', { referrer: 'https://opax.com.au/' }, false],
  ];
  for (const [name, options, interacted] of cases) {
    const p = page([answer()], options);
    await p.ask('link');
    const started = one(p.events, 'opax_ask_started');
    assert.equal(started.interacted, interacted, name);
    assert.equal(askLikelyBot('opax_ask_started', started), !interacted, name);
  }
});

test('the home page\'s note makes the question a home question once, with or without a referrer; anything else is a link', () => {
  const home = page([], { session: { ...TOUCHED, 'opax:ask-from': 'home' }, referrer: 'https://opax.com.au/' });
  assert.equal(home.arrival(), 'home');
  assert.equal(home.stored.has('opax:ask-from'), false, 'the note is read once');
  assert.equal(home.arrival(), 'link', 'a later link on the page is a link');
  const stripped = page([], { session: { ...TOUCHED, 'opax:ask-from': 'home' } });
  assert.equal(stripped.arrival(), 'home', 'the note does not need a referrer');
  assert.deepEqual([stripped.landed.interacted, stripped.landed.inSite], [true, true]);
  assert.equal(page([], { session: { ...TOUCHED, 'opax:ask-from': 'private words' }, referrer: 'https://opax.com.au/' }).arrival(), 'link');
  assert.equal(page([]).arrival(), 'link');
  assert.match(app, /else \{ runAsk\(q, askArrivalTrigger\(\)\); askedInPlace = onAskPage; \}/);
  assert.deepEqual(cleanEvent('opax_ask_started', { trigger: 'home', interacted: true }), { trigger: 'home', interacted: true });
});

/** The shared event script (public/events.js, as built) on a page at `pathname`. */
function eventsPage(pathname) {
  const listeners = new Map(), stored = new Map();
  const location = { hostname: 'opax.com.au', origin: 'https://opax.com.au', href: `https://opax.com.au${pathname}`, pathname, search: '' };
  const context = {
    URL, Element: class {}, navigator: {}, window: { location }, location, document: {},
    sessionStorage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)) },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    addEventListener: (type, handler) => listeners.set(type, [...(listeners.get(type) || []), handler]),
    dispatchEvent: (event) => { for (const handler of listeners.get(event.type) || []) handler(event); },
  };
  runInNewContext(readFileSync(new URL('../public/events.js', import.meta.url), 'utf8'), context);
  return { stored, fire: (type, target = {}, extra = {}) => context.dispatchEvent({ type, target, ...extra }) };
}
const form = (action, fields = {}) => ({ tagName: 'FORM', id: '', getAttribute: (name) => (name === 'action' ? action : null), elements: fields, closest: () => null });
const link = (href) => ({ tagName: 'A', closest: (selector) => (/^a/.test(selector) ? { getAttribute: () => href, closest: () => null, classList: { contains: () => false }, dataset: {} } : null) });

test('the first press, key, touch or wheel marks the tab, and nothing else does', () => {
  for (const type of ['pointerdown', 'keydown', 'touchstart', 'wheel']) {
    const p = eventsPage('/subject/person/someone');
    assert.equal(p.stored.size, 0);
    p.fire(type);
    assert.deepEqual([...p.stored], [['opax:touched', '1']], type);
  }
  const p = eventsPage('/');
  p.fire('scroll');
  assert.equal(p.stored.size, 0);
});

test('the home page\'s question box and sample questions leave the home note; its search box and other pages do not', () => {
  const box = eventsPage('/');
  box.fire('submit', form('/ask'));
  assert.deepEqual(Object.fromEntries(box.stored), { 'opax:touched': '1', 'opax:ask-from': 'home' });
  const background = eventsPage('/');
  background.fire('click', form('/ask'));
  assert.equal(background.stored.has('opax:ask-from'), false, 'a click that lands on the form is not a question');
  background.fire('submit', link('/ask?q=x'));
  assert.equal(background.stored.has('opax:ask-from'), false);
  const sample = eventsPage('/');
  sample.fire('click', link('/ask?q=Who+funds+the+Labor+Party%3F'));
  assert.equal(sample.stored.get('opax:ask-from'), 'home');
  assert.ok(![...sample.stored.values()].join(' ').includes('Labor'), 'the question itself is never kept');
  const search = eventsPage('/');
  search.fire('submit', form('/ask', { view: {} }));
  search.fire('click', link('/ask?view=search'));
  search.fire('click', link('/about'));
  search.fire('click', link('https://example.com/ask?q=x'));
  assert.equal(search.stored.has('opax:ask-from'), false);
  const newTab = eventsPage('/');
  newTab.fire('click', link('/ask?q=x'), { metaKey: true });
  assert.equal(newTab.stored.has('opax:ask-from'), false, 'a question opened in a new tab leaves no note in this one');
  const elsewhere = eventsPage('/search');
  elsewhere.fire('click', link('/ask?q=x'));
  assert.equal(elsewhere.stored.has('opax:ask-from'), false);
});

// --- a cold /ask?q= address waits for the reader --------------------------------

test('the landing rule: a cold address waits; the home page, a marked tab from the site, a reload and back or forward do not', () => {
  const cases = [
    ['a cold address in a fresh browser', { session: {} }, false],
    ['a cold address, storage blocked', {}, false],
    ['a link from another site', { session: {}, referrer: 'https://www.google.com/' }, false],
    ['a typed address in a tab used before', { session: TOUCHED }, false],
    ['a same-site referrer in a tab nobody touched', { session: {}, referrer: 'https://opax.com.au/' }, false],
    ['a reload nobody touched', { session: {}, navigation: 'reload' }, false],
    ['the home page, referrer stripped', { session: { ...TOUCHED, 'opax:ask-from': 'home' } }, true],
    ['the home page', { session: { ...TOUCHED, 'opax:ask-from': 'home' }, referrer: 'https://opax.com.au/' }, true],
    ['a link on another page of the site', { session: TOUCHED, referrer: 'https://opax.com.au/subject/person/someone' }, true],
    ['a reload of a question in a used tab', { session: TOUCHED, navigation: 'reload' }, true],
    ['back or forward to a question in a used tab', { session: TOUCHED, navigation: 'back_forward' }, true],
    ['from the site, storage blocked', { referrer: 'https://opax.com.au/' }, true],
  ];
  for (const [name, options, inSite] of cases) {
    const p = page([], options);
    assert.equal(p.landed.inSite, inSite, name);
    assert.equal(p.waits({ first: true, navigated: false, arrivedInSite: p.landed.inSite, waiting: false }), !inSite, name);
  }
});

test('the landing rule: only the first page of a visit waits, and navigation inside the app never does', () => {
  const { waits } = page([]);
  // In-app links, suggested questions and back or forward set the navigation flag.
  assert.equal(waits({ first: false, navigated: true, arrivedInSite: false, waiting: false }), false);
  assert.equal(waits({ first: false, navigated: true, arrivedInSite: false, waiting: true }), false, 'back to the waiting question asks it');
  assert.equal(waits({ first: true, navigated: true, arrivedInSite: false, waiting: false }), false);
  // A later draw of the page with no navigation: asks as it always has, unless that question is the one waiting.
  assert.equal(waits({ first: false, navigated: false, arrivedInSite: false, waiting: false }), false);
  assert.equal(waits({ first: false, navigated: false, arrivedInSite: false, waiting: true }), true);
});

test('route() holds a cold question, never a draft, and the box asks it as "direct"', () => {
  // draft=1 is decided first and never asks; then the rule; then the ask.
  assert.match(app, /if \(draft\) focusEntry\("ask-input"\);\n\s+else if \(askWaitsForTap\(\{ first: firstLoad, navigated, arrivedInSite: askArrival\.inSite, waiting: askDirectWaiting === q \}\)\) holdDirectAsk\(q\);\n\s+else \{ runAsk\(q, askArrivalTrigger\(\)\); askedInPlace = onAskPage; \}/);
  // The flag is set by the app's own navigation and by back and forward, and read once per route.
  assert.match(app, /history\.pushState\(null, "", to\);\n  routeNavigated = true;\n  route\(options\);/);
  assert.match(app, /addEventListener\("popstate", \(\) => \{ routeNavigated = true; route\(\); \}\);/);
  assert.match(app, /const navigated = routeNavigated;\n  routeNavigated = false;/);
  const hold = between('function holdDirectAsk(q) {', '\n}\n');
  assert.doesNotMatch(hold, /runAsk|askRecord|askFetch|fetch\(|loadTurnstile/, 'holding asks nothing and starts no check');
  assert.match(hold, /trackOutcome\("opax_ask_direct_shown", \{ from_section: "ask", interacted: pageInteracted \}\);/);
  assert.match(hold, /classList\.add\("visually-hidden"\)/, 'the line is read out, not drawn: nothing moves');
  assert.match(app, /runAsk\(q, askDirectWaiting !== null && q === askDirectWaiting\.trim\(\) \? "direct" : "submit"\);/);
  assert.match(between('async function runAsk(', 'renderRegisterNote(question);'), /askDirectWaiting = null;/, 'any question asked ends the wait');
});

test('the waiting event and the direct trigger cross the boundary as fixed words; a tapped direct question is not a bot', () => {
  assert.deepEqual(cleanEvent('opax_ask_direct_shown', { from_section: 'ask', interacted: false, question: 'private' }), { from_section: 'ask', interacted: false });
  assert.equal(askLikelyBot('opax_ask_direct_shown', { from_section: 'ask', interacted: false }), false);
  const started = cleanEvent('opax_ask_started', { trigger: 'direct', interacted: true });
  assert.deepEqual(started, { trigger: 'direct', interacted: true });
  assert.equal(askLikelyBot('opax_ask_started', started), false);
});
