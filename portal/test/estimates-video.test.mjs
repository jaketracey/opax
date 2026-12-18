import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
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
    for (const hl of h.highlights) {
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
