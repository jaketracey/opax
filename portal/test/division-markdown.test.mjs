import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as markdown from '../public/division-markdown.js';
import {renderBillAnswer as rawBillAnswer, renderDivisionAnswer, renderPersonAnswer} from '../src/seo-content.ts';
const renderBillAnswer = (bill, people, slugs, related = [], query = {}) => rawBillAnswer(bill, people, slugs, related, query);
const {renderDivisionMarkdown:render, divisionPlain, billNoteRepair}=markdown;
const read = name => JSON.parse(readFileSync(new URL(`../public/${name}`,import.meta.url),'utf8'));
const bill = read('bills/au-federal-s1488.json');
const division = bill.divisions.find(d=>d.key==='federal-senate-10178');

test('paragraphs and explicit line breaks survive text repairs',()=>{
 assert.equal(render('First\nline\n\nSecond'),'<p>First<br>line</p><p>Second</p>');
 assert.equal(billNoteRepair('"the guillotine"(Read more here. )\n\nNext'), '"the guillotine" (Read more here.)\n\nNext');
 assert.equal(render('[Policy](/policies/21)'),'<p><a href="https://theyvoteforyou.org.au/policies/21" rel="noopener" target="_blank">Policy&nbsp;↗︎</a></p>');
});
test('all supported headings use small bold blocks, never h1 or h2',()=>{
 const html=render('# One\n## Two\n### Three');
 assert.equal((html.match(/class="division-markdown-heading"/g)||[]).length,3);
 assert.match(html,/<strong>Three<\/strong>/);assert.doesNotMatch(html,/<h[12]/);
});
test('quotes, blank quoted paragraphs and emphasis render as blocks',()=>{
 assert.equal(render('> **Bold**\n>\n> *Italic*'),'<blockquote><p><strong>Bold</strong></p><p><em>Italic</em></p></blockquote>');
 assert.equal(render('A > B'),'<p>A &gt; B</p>');
 assert.equal(render('> *(1) Quoted item*'),'<blockquote><p><em>(1) Quoted item</em></p></blockquote>');
});
test('unordered and numbered lists preserve numbering and continuation',()=>{
 assert.equal(render('- One\n* Two\n\n3. Three\n   continued\n4. Four'),'<ul><li>One</li><li>Two</li></ul><ol start="3"><li>Three<br> continued</li><li>Four</li></ol>');
});
test('links keep source treatment and emphasis; HTML is escaped',()=>{
 const html=render('**Bold** and *italic*: [**source**](https://example.test/a?x=1&y=2)\n<script>alert("x")</script>');
 assert.match(html,/<strong>Bold<\/strong> and <em>italic<\/em>/);
 assert.match(html,/<a href="https:\/\/example.test\/a\?x=1&amp;y=2" rel="noopener" target="_blank"><strong>source<\/strong>&nbsp;↗︎<\/a>/);
 assert.match(html,/&lt;script&gt;alert \(&quot;x&quot;\)&lt;\/script&gt;/);assert.doesNotMatch(html,/<script/);
 assert.match(render('[Act](https://example.test/Act_(1995))'),/href="https:\/\/example.test\/Act_\(1995\)"/);
});
test('javascript, data, ftp and protocol-relative links are refused',()=>{
 for(const href of ['javascript:alert(1)','data:text/html,evil','//evil.test','ftp://evil.test'])assert.doesNotMatch(render(`[label](${href})`),/<a\b/);
 assert.doesNotMatch(render('["><img src=x onerror=alert(1)>](https://example.test/)'),/<img\b|onerror="/);
});
test('flattened TVFY fixture preserves words, first sentence and source links',()=>{
 const html=render(division.question);
 assert.match(html,/<strong>What is the bill&#39;s main idea\?<\/strong>/);
 assert.match(html,/<blockquote><p><em>Amends the Criminal Code Act 1995/);assert.doesNotMatch(html,/###|&gt; /);
 assert.ok(html.startsWith('<p>The majority voted against a <a'));
 const visible=html.replace(/&nbsp;↗︎/g,'').replace(/<\/?(?:p|blockquote)[^>]*>/g,' ').replace(/<[^>]+>/g,'').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
 assert.equal(visible,divisionPlain(division.question));
});
test('SPA shares the SSR renderer and retains title/stage stripping and sentence splitting',()=>{
 const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const funcs=['billNoteRepair','billNoteHTML','billStripTitle','billStripStage','billQuestionParts'].map(name=>src.slice(src.indexOf(`function ${name}(`)).split('\n}\n')[0]+'\n}').join('\n');
 const c={divisionMarkdown:markdown,BILL_DESCRIPTION:/^(this (is|division|motion|amendment)\b|the (majority|motion) )/i,BILL_PLACEHOLDER:/^(long debate text truncated|text truncated|no text recorded)\.?$/i,billFlat:divisionPlain};
 runInNewContext(funcs,c);
 assert.equal(c.billNoteHTML(division.question),render(division.question));
 assert.equal(c.billQuestionParts(division,bill).note,division.question);
 const fake={question:'Example Bill - Second reading - A sufficiently long first sentence about the motion.\n\n### Background\n> More **detail** about the record and what it means for this bill and its readers.',stage:'Second reading'};
 const parts=c.billQuestionParts(fake,{title:'Example Bill'});
 assert.equal(parts.head,'A sufficiently long first sentence about the motion.');assert.match(c.billNoteHTML(parts.note),/<blockquote>/);
});
test('bill tables link to the division whose SSR retains the formatted question',()=>{
 const billHTML=renderBillAnswer(bill,[],new Map()).html;
 assert.match(billHTML,/href="\/doc\/division-federal-senate-10178"/);
 assert.doesNotMatch(billHTML,/###|&gt; |<blockquote>/);
 for(const html of [renderDivisionAnswer(read('divisions/division-federal-senate-10178.json'),[],new Map()).html]){
  assert.doesNotMatch(html,/###|&gt; /);assert.match(html,/<blockquote>/);
  assert.match(html,/<strong>What is the bill&#39;s main idea\?<\/strong>/);
  assert.match(html,/The majority voted against/);assert.equal((html.match(/<h1\b/g)||[]).length,1);
 }
});
test('MP vote tables link to the question instead of repeating its Markdown',async()=>{
 const data={'1':{name:'Example Member',jurisdiction:'federal',for:[{name:'Example Bill',date:'2026-04-01',division_slug:'division-fixture',question:division.question}],against:[]}};
 const read=async path=>{if(path==='/votes.json')return data;if(path.startsWith('/graph/money'))return JSON.parse(readFileSync(new URL('../public'+path,import.meta.url),'utf8'));throw Error('No fixture');};
 const html=(await renderPersonAnswer({pid:'1',name:'Example Member',states:[],chambers:['senate']},read,new Map(),undefined,undefined,{})).html;
 assert.match(html,/href="\/doc\/division-fixture">Example Bill/);
 assert.doesNotMatch(html,/###|&gt; |<blockquote>/);
});

test('escaped legal asterisks stay visible without starting emphasis', () => {
 const words = String.raw`A \*course of study or a \*Commonwealth supported student. _Reasons_ and **costs**.`;
 assert.equal(render(words), '<p>A *course of study or a *Commonwealth supported student. <em>Reasons</em> and <strong>costs</strong>.</p>');
 assert.equal(divisionPlain(words), 'A *course of study or a *Commonwealth supported student. Reasons and costs.');
 assert.equal(render('[A \\*course](javascript:bad)'), '<p>A *course</p>');
});

test('the 2,000-character limit is qualified only for the relevant source and length', () => {
 const url = 'https://theyvoteforyou.org.au/divisions/representatives/2026-08-20/2';
 const d = { question: 'x'.repeat(1999) + '🗳', source_url: url, members: [], bills: [] };
 const html = renderDivisionAnswer(d, [], new Map()).html;
 assert.ok(html.includes(d.question));
 assert.match(html, /OPAX shows up to 2,000 characters/);
 assert.ok(html.includes('href="' + url + '"'));
 assert.doesNotMatch(html, /continues|was cut off/);
 for (const item of [
   {...d, question:d.question.slice(0,-2)}, {...d, question:d.question+'a'},
   {...d, source_url:'https://data.openaustralia.org.au/scrapedxml/house/2026-08-20.xml'},
   {...d, source_url:url.replace('.au/', '.au.example/')}, {...d, source_url:'javascript:bad'},
 ]) assert.equal(markdown.divisionLimitHTML(item), '');
});

test('division references require a matching chamber and date, and never use a legacy key as a number', () => {
 const d = { key:'federal-senate-123', house:'senate', jurisdiction:'federal', date:'2026-11-26' };
 const url = 'https://theyvoteforyou.org.au/divisions/senate/2026-11-26/6';
 const reference = change => markdown.divisionReading({...d, ...change}, 'Division').reference;
 assert.equal(reference({source_url:url}), 'Division 6');
 assert.equal(reference({key:'federal-senate-oa-2026-11-26-1'}), 'Division 1');
 for (const change of [
  {}, {source_url:url.replace('.au/', '.au.example/')}, {source_url:url, house:'representatives'},
  {source_url:url, date:'2026-11-25'}, {key:'federal-senate-oa-2026-11-24-1'},
  {key:'vic-lc-2026-11-26-2', house:'vic_lc', jurisdiction:'nsw'},
 ]) assert.equal(reference(change), '');
});

test('the original stays beside the result and the length notice precedes the open source summary', () => {
 const d = read('divisions/division-federal-representatives-10620.json');
 const { html } = renderDivisionAnswer(d, [], new Map());
 const text = render(d.question);
 assert.ok(html.includes(text));
 assert.ok(html.indexOf('href="' + d.source_url + '"') < html.indexOf('Summary from They Vote For You'));
 assert.ok(html.indexOf('OPAX shows up to 2,000 characters') < html.indexOf(text));
 assert.equal(html.split('OPAX shows up to 2,000 characters').length - 1, 1);
 assert.match(markdown.divisionLimitHTML(d), /Read the source on They Vote For You/);
});

test('the reader omits a repeated plain heading while keeping links, explicit motions and source text', () => {
 const name = 'Treasury Laws  Amendment Bill 2026';
 const same = markdown.divisionReading({name, question:name}, divisionPlain(name));
 assert.match(same.html, /no separate wording/);
 assert.doesNotMatch(same.html, /Treasury Laws/);
 const linked = '[Background](https://example.org/)';
 const detail = markdown.divisionReading({name:linked, question:linked}, 'Background');
 assert.match(detail.html, /href="https:\/\/example.org\/"/);
 const question = 'That the bill be now read a third time.';
 const motion = markdown.divisionReading({name:question, question}, question);
 assert.equal(motion.heading, 'Question');
 assert.equal(motion.html, render(question));
});

test('published repeats link to the counted division and preserve the original summary', () => {
 const repeats = read('divisions/index.json').divisions.filter(row => row.duplicate_of);
 assert.ok(repeats.length);
 const votes = d => d.members.filter(m => ['aye','no'].includes(m.vote)).map(m => [m.person_id,m.vote]).sort();
 for (const row of repeats) {
  const d = read('divisions/'+row.slug+'.json');
  const counted = read('divisions/division-'+row.duplicate_of+'.json');
  assert.equal(d._meta.duplicate_of, counted.key);
  assert.notEqual(counted.key, d.key);
  assert.ok(!counted._meta.duplicate_of);
  assert.deepEqual([counted.date,counted.house,counted.ayes,counted.noes], [d.date,d.house,d.ayes,d.noes]);
  assert.ok(votes(d).length);
  assert.deepEqual(votes(d), votes(counted));
  for (const html of [markdown.divisionReading(d,d.name).html, renderDivisionAnswer(d,[],new Map()).html]) {
   assert.ok(html.includes('href="/doc/'+counted.slug+'"'), d.key);
   assert.match(html, /duplicate/i);
   assert.ok(html.includes(render(d.question)));
  }
 }
});

test('a missing, malformed, self or cross-chamber reference cannot become a division link', () => {
 const d = read('divisions/division-federal-representatives-346.json');
 for (const duplicate_of of [null, undefined, d.key, 'federal-senate-347', 'federal-representatives-347/other', 'federal-representatives-347" onclick="bad']) {
  const item = {...d, _meta: {...d._meta, duplicate_of}};
  assert.doesNotMatch(markdown.divisionReading(item,d.name).html, /href="\/doc\//);
 }
});
