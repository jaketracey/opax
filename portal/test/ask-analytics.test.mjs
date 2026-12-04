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
  between('/* --- the Ask check', '/** How long a page waits for an aggregate count'),
  between('async function readAskStream(', '/**\n * The tail of a half-arrived answer'),
  'globalThis.askRecord = askRecord; globalThis.ASK_CHECK_WAIT_MS = ASK_CHECK_WAIT_MS;',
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
function page(responses) {
  const events = [], listeners = new Map(), timers = new Map(), requests = [], widgets = [], removed = [];
  let nextTimer = 1;
  const context = {
    URL, TextDecoder, DOMException, Promise, Error, TypeError, Object, Math,
    performance: { now: () => 0 },
    location: { pathname: '/ask', href: 'https://opax.com.au/ask?q=private' },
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
    document: { getElementById: () => ({}), createElement: () => ({ style: {}, setAttribute() {} }), body: { appendChild() {} }, head: { appendChild() {} } },
  };
  context.window = { turnstile: { render: (_box, options) => { widgets.push(options); return widgets.length; }, remove: (id) => removed.push(id) } };
  runInNewContext(CODE, context);
  return {
    events, requests, widgets, removed, timers,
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
  for (const trigger of ['submit', 'chip', 'builder', 'followup', 'page', 'retry', 'filter']) {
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
  assert.deepEqual(cleanEvent('opax_ask_check_shown', one(p.events, 'opax_ask_check_shown')), { from_section: 'ask', trigger: 'submit', interacted: false });
  assert.deepEqual(cleanEvent('opax_ask_check_passed', one(p.events, 'opax_ask_check_passed')), { from_section: 'ask', duration_ms: 0, challenged: false, trigger: 'submit', interacted: false });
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
  assert.deepEqual(p.removed, []);
});

test('Turnstile giving up on a visible challenge fails with reason check and challenged', async () => {
  const p = page([challenge()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0]['before-interactive-callback']();
  p.widgets[0]['timeout-callback']();
  await assert.rejects(asking, /The check timed out/);
  const failed = one(p.events, 'opax_ask_failed');
  assert.deepEqual([failed.reason, failed.challenged], ['check', true]);
});

test('a token the Worker refuses is a failed check, not a guard limit', async () => {
  const p = page([challenge(), challenge()]);
  const asking = p.ask('submit');
  await settle();
  p.widgets[0].callback('refused');
  await assert.rejects(asking);
  assert.equal(one(p.events, 'opax_ask_failed').reason, 'check');
  assert.equal(p.requests.length, 2);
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
