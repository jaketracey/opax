import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { MockLanguageModelV4 } from 'ai/test';
import { buildEstimatesVideo } from '../../scripts/build_estimates_video.mjs';
import { loadWorker, offline, outbound } from './worker-harness.mjs';
import { importBundle } from './fixtures/import-bundle.mjs';

test('published hearing cards, both parts, local highlights and Ask share one transcript key', async t => {
  const root = await mkdtemp(join(tmpdir(), 'opax-hearings-'));
  const restore = offline();
  t.after(async () => { restore(); await rm(root, {recursive:true, force:true}); });
  await copyFile(new URL('../public/index.html', import.meta.url), join(root, 'index.html'));
  const index = await buildEstimatesVideo(join(root, 'hubs'));
  const worker = await loadWorker(new URL('../src/index.ts', import.meta.url).pathname, root);
  const ask = (hearing, question) => worker.fetch('/api/ask', { method:'POST', headers:{ 'content-type':'application/json' },
    body:JSON.stringify({ hearing, question }) });
  const october = index.hearings.filter(h => h.date.startsWith('2026-10'));
  assert.equal(october.length, 14);
  const html = await (await worker.fetch('/video/estimates')).text();
  assert.equal(html.match(/class="hearing-card"/g).length, index.hearings.length);
  assert.doesNotMatch(html, /youtube-nocookie\.com\/embed|data-video-id=/);
  for (const h of october) {
    assert.ok(html.includes(`href="/video/estimates/${h.ref}"`));
    const page = await (await worker.fetch('/video/estimates/' + h.ref)).text();
    assert.ok(page.includes(`data-hearing="${h.ref}"`));
    assert.ok(page.includes(`rel="canonical" href="https://opax.com.au/video/estimates/${h.ref}"`));
    assert.match(page, /src="\/estimates-video\.js"/);
    assert.doesNotMatch(page, /youtube-nocookie\.com\/embed|src="\/app\.js/);
    assert.deepEqual([...page.matchAll(/data-video-id="([^"]+)"/g)].map(m => m[1]), h.videos.map(v => v.id));
    assert.equal(h.highlights.length, 3);
    const turns = JSON.parse(await readFile(join(root, 'hubs/hearing-turns', h.ref + '.json'))).turns;
    const highlights = JSDOM.fragment(page).querySelectorAll('.hearing-summary article');
    assert.equal(highlights.length, h.highlights.length);
    for (const [i, hl] of h.highlights.entries()) {
      const quotes = highlights[i].querySelectorAll('blockquote p');
      assert.equal(quotes.length, hl.seq.length);
      for (const [j, seq] of hl.seq.entries()) {
        assert.equal(quotes[j].textContent, turns[seq-1].text, `hearing ${h.ref}, turn ${seq}`);
      }
      const result = await (await ask(h.ref, hl.question)).json();
      assert.equal(result.answer, hl.text);
      assert.ok(result.machine_notice);
      assert.deepEqual(result.sources.map(s => s.snippet), hl.seq.map(n => turns[n-1].text));
      assert.ok(result.sources.every(s => s.cited && s.url === h.source && s.date === h.date));
    }
  }
  for (const h of index.recordings) {
    assert.ok(!html.includes(`href="/video/estimates/${h.ref}"`));
    for (const v of h.videos) assert.ok(html.includes('watch?v=' + v.id));
    assert.equal((await worker.fetch('/video/estimates/' + h.ref)).status, 404);
  }
  const result = await (await ask('30040', 'What was the evidence on negative equity?')).json();
  assert.ok(result.sources.some(s => /negative equity/i.test(s.snippet)));
  assert.ok(result.sources.every(s => s.resource.startsWith('committees/estimate/30040/')));
  assert.deepEqual((await (await ask('30040', 'Nosuchtermxyz?')).json()).sources, []);
  for (const key of [null, false, '30044', '00000', '../30043', '30043.json', ['30043']]) {
    assert.equal((await ask(key, 'Who is the Prime Minister?')).status, 404);
  }
  assert.deepEqual(outbound, [], 'no model call or network access to build, read, or ask without a key');
});

test('a long Hansard turn preserves literal markup on both sides of the metadata limit', async () => {
  const compiled = await build({entryPoints:[new URL('../src/estimates-video.ts', import.meta.url).pathname],
    bundle:true, write:false, platform:'browser', format:'esm', external:['node:*']});
  const {estimatesVideoPage} = await importBundle(compiled.outputFiles[0].text, 'estimates-video');
  const text = `<b>Opening</b> & "quoted"\n${'Evidence. '.repeat(550)}\n</p><em>Closing</em> &amp; 'end'`;
  const hearing = {ref:'12345', committee:'Economics', date:'2026-10-28', revision:'Proof',
    source:'https://parlinfo.aph.gov.au/', videos:[], summary:'Summary',
    highlights:[{title:'Evidence', text:'Summary', question:'What was said?', seq:[1]}]};
  const read = async path => path === '/hubs/estimates-video.json' ? {hearings:[hearing]} :
    {ref:hearing.ref, turns:[{speaker:'Chair', pages:[1,2], text}]};
  const page = await estimatesVideoPage(read, hearing.ref);
  const quote = JSDOM.fragment(page.html).querySelector('.hearing-summary blockquote p');
  assert.equal(quote.childElementCount, 0);
  assert.equal(quote.textContent, text);
});

test('editing a hearing question retires its answer and the next question keeps the same hearing', async t => {
  const dom = new JSDOM(`<section class="hearing-ask" hidden>
    <form data-hearing="30040">
      <textarea name="question" rows="2"></textarea>
      <button type="submit">Ask OPAX</button><button type="button" data-cancel hidden>Cancel</button>
      <div class="hearing-prompts"><button type="button" data-question>How many were built?</button></div>
    </form>
    <p role="status"></p><div data-answer tabindex="-1"></div>
  </section>`);
  const { document, Event } = dom.window;
  t.after(() => dom.window.close());
  const form = document.querySelector('form');
  const field = form.elements.question;
  const answer = document.querySelector('[data-answer]');
  answer.scrollIntoView = () => {};
  const status = document.querySelector('[role=status]');
  const prompts = form.querySelector('.hearing-prompts');
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/ask');
    requests.push(JSON.parse(init.body));
    return Response.json({ answer:'Two completed.', sources:[{title:'Economics · p. 1', snippet:'Two.'}] });
  });
  const { wireAsk } = await import('../public/estimates-video.js');
  wireAsk(form);
  prompts.querySelector('button').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(answer.textContent, /Two completed/);
  answer.querySelector('details').open = true;
  field.focus();
  field.value = 'How many were cancelled?';
  field.dispatchEvent(new Event('input'));
  assert.equal(answer.textContent, '', 'previous evidence must not appear to support the edited draft');
  assert.equal(answer.childElementCount, 0);
  assert.equal(status.textContent, '');
  assert.equal(prompts.hidden, false);
  assert.equal(document.activeElement, field);
  assert.equal(requests.length, 1);
  form.requestSubmit();
  await new Promise(resolve => setImmediate(resolve));
  const another = answer.querySelector('button');
  assert.equal(another.textContent, 'Ask another question');
  another.click();
  assert.equal(document.activeElement, field);
  assert.equal(field.value, '');
  assert.equal(field.rows, 2);
  assert.equal(prompts.hidden, false);
  assert.equal(answer.childElementCount, 0);
  assert.deepEqual(requests, [
    {hearing:'30040', question:'How many were built?'},
    {hearing:'30040', question:'How many were cancelled?'},
  ]);
});

test('free text uses the budgeted Ask writer with evidence from the selected hearing alone', async () => {
  const compiled = await build({entryPoints:[new URL('../src/hearing-ask.ts', import.meta.url).pathname],
    bundle:true, write:false, platform:'browser', format:'esm', external:['node:*']});
  const {askHearing} = await importBundle(compiled.outputFiles[0].text, 'hearing-ask');
  const h = {committee:'Economics', date:'2026-10-28', ref:'12345', source:'https://parlinfo.aph.gov.au/', highlights:[]};
  const turns = [{speaker:'Ms Smith', pages:[31], text:'Our housing program delivered 45 new homes in September.'}];
  let billed = false;
  const text = 'Ms Smith said the housing program delivered 45 homes in September.';
  const model = new MockLanguageModelV4({doGenerate: () => ({
    content:[{type:'text', text:JSON.stringify({sentences:[{text, facts:[1]}]})}],
    finishReason:{unified:'stop', raw:'stop'}, warnings:[],
    usage:{inputTokens:{total:10,noCache:10,cacheRead:0,cacheWrite:0},outputTokens:{total:5,text:5,reasoning:0}},
  })});
  const options = { model, modelBudgetSpent:async()=>false, dailyBudget:{reserve:async()=>({settle:async()=>{ billed=true; }})} };
  const answer = await askHearing(h, turns, 'How many homes did the housing program deliver?', options, new AbortController().signal);
  assert.ok(billed);
  assert.equal(answer.answer, text);
  assert.equal(answer.sources[0].url, h.source);
  assert.ok(answer.sources[0].cited);
  const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
  assert.match(prompt, /Economics estimates, 2026-10-28/);
  assert.match(prompt, /delivered 45 new homes/);
});
