// Use the routed federal receipts calculation and both API response formats,
// then pass the citation ranges through the web app's actual Markdown renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

const root = new URL('../',import.meta.url);
const bundle = await build({stdin:{
  contents:"export * from './src/ask-money-routing'; export * from './src/research-response';",
  resolveDir:root.pathname,
}, bundle:true, platform:'node', write:false, format:'esm'});
const api = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const question = 'Who takes the most money from the gambling lobby?';
const assets = {fetch:async request => {
  try { return new Response(readFileSync(new URL('public'+new URL(request.url).pathname,root))); }
  catch (error) { if (error.code === 'ENOENT') return new Response('',{status:404}); throw error; }
}};
const routed = await api.federalPartyMoneyAnswer({question},assets);
const payload = api.publicPartyMoneyAnswer(routed);
const app = readFileSync(new URL('public/app.js',root),'utf8');
const slice = (a,b) => app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
function render(out) {
  const {window} = new JSDOM('<div id="ask-answer" class="answer"></div>',{url:'https://opax.com.au/ask'});
  const {document, NodeFilter, Node} = window;
  let resize;
  const renderAnswer = runInNewContext(
    slice('function normaliseAnswerBullets','function renderEvidenceAnswer')+
    slice('const tableFit =','function renderAskDateRuler')+'; renderAnswer',
    {document,NodeFilter,Node,URL,displayTitle:s=>s.title,
      ResizeObserver:class {constructor(callback){resize=callback} observe(){}},
    });
  const box = document.querySelector('#ask-answer');
  box.askEvidence = out.sources.map(source => ({...source,answerRanges:Object.entries(out.citations)
    .filter(([key])=>key.split('/')[0]===source.resource).flatMap(([,ranges])=>ranges)}));
  renderAnswer(box,out.answer,out);
  return {box,resize};
}

for (const stream of [false,true]) test('calculated gambling answer keeps one complete, cited table in '+(stream?'SSE':'JSON'),async()=>{
  const response = api.federalPartyMoneyResponse(routed,new Request('https://opax.com.au/api/ask'+(stream?'?stream=1':'')));
  const wire = await (await api.withAnswerLanguage(response,question)).text();
  const out = JSON.parse(stream?wire.match(/^event: done\ndata: (.+)$/m)[1]:wire);
  assert.equal(out.answer_status,'calculated');
  assert.equal(out.answer,payload.answer);
  assert.deepEqual(out.citations,payload.citations);
  assert.equal(out.sources.length,9);
  assert.equal(out.money_facts,undefined);
  assert.equal(out.answer.split('leads parties receiving money').length,2);
  const {box,resize} = render(out);
  assert.doesNotMatch(box.textContent,/\||⟦source:|\]\(https/);
  assert.equal(box.querySelectorAll('table').length,1);
  const table = box.querySelector('table');
  assert.deepEqual([...table.querySelectorAll('thead th[scope=col]')].map(node=>node.textContent),
    ['Recipient','Donations','Share','All receipt types']);
  assert.equal(table.querySelectorAll('thead th.cell-num').length,3);
  assert.equal(table.tBodies[0].rows.length,5);
  for (const [i,row] of [...table.tBodies[0].rows].entries()) {
    assert.equal(row.cells.length,4);
    assert.equal(row.querySelector('th[scope=row]').textContent,['Liberal','Labor','Nationals','LNP','Total, 4 parties'][i]);
    assert.equal(row.querySelectorAll('td.cell-num').length,3);
    const citation = row.cells[3].querySelector('button.ask-citation');
    assert.equal(citation.textContent,String(i+3));
    assert.ok(citation.getAttribute('aria-label').includes(out.sources[i+2].title));
  }
  const first = table.tBodies[0].rows[0];
  assert.equal(first.cells[1].textContent,'$2,044,652');
  assert.equal(first.cells[2].textContent,'49%');
  assert.match(first.cells[3].textContent,/^\$5,332,306/);
  assert.equal(first.querySelector('.cell-note').textContent,'(mostly other receipts)');
  assert.equal(box.querySelectorAll('button.ask-citation').length,9);
  assert.ok(box.querySelector('a[href="https://opax.com.au/money/explain"]'));
  for (const a of box.querySelectorAll('a')) assert.equal(a.origin,'https://opax.com.au');
  const style = box.ownerDocument.createElement('style');
  style.textContent = readFileSync(new URL('public/style.css',root),'utf8');
  box.ownerDocument.head.append(style);
  const target = table.parentElement;
  const overflow = () => box.ownerDocument.defaultView.getComputedStyle(target).overflowX;
  assert.equal(target.getAttribute('role'),'region');
  assert.ok(target.getAttribute('aria-label'));
  Object.defineProperties(target,{clientWidth:{value:280},scrollWidth:{value:370,configurable:true}});
  resize([{target}]);
  assert.equal(target.tabIndex,0);
  assert.equal(overflow(),'auto');
  Object.defineProperty(target,'scrollWidth',{value:281});
  resize([{target}]);
  assert.equal(target.hasAttribute('tabindex'),false);
  assert.equal(overflow(),'clip');
});

test('fallback preserves the calculated ranking while genuine raw output still triggers the prose guard', async()=>{
  const checked = await (await api.withFallbackPeriod(Response.json(payload),{kind:'all',label:''})).json();
  assert.equal(checked.answer,payload.answer);
  const raw = 'Disclosed receipt: Example → Labor — $500 in disclosed political receipts.';
  const result = api.normaliseWrittenPayload({...payload,answer:payload.answer+'\n\n'+raw},question);
  assert.ok(!result.answer.includes(raw));
  const untrusted = api.normaliseWrittenPayload({...payload,money_ranking:false},question);
  assert.doesNotMatch(untrusted.answer,/\| Recipient \|/);
});

test('escaped pipes, multiple row citations and untrusted Markdown stay in their cells',()=>{
  const answer = '| Item | Share |\n| --- | ---: |\n| [A \\| B](/money) | <1% |\n| [unsafe](https://example.org) <img> | 2% |';
  const end = answer.indexOf('\n| [unsafe]');
  const {box} = render({answer,sources:[{resource:'a',title:'A'},{resource:'b',title:'B'}],citations:{a:[[34,end]],b:[[34,end]]}});
  const [first,last] = box.querySelectorAll('tbody tr');
  assert.equal(first.cells.length,2);
  assert.equal(first.querySelector('a').textContent,'A | B');
  assert.equal(first.cells[1].querySelectorAll('.ask-citation').length,2);
  assert.ok(first.cells[1].classList.contains('cell-num'));
  assert.equal(last.querySelector('a, img'),null);
});
