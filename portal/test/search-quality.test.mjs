// Search results for a speaker's committee evidence (15 Nov 2026):
// (a) the passage shown is one with words in it, not the transcript's speaker
//     label, when the query is just the speaker's name;
// (b) the turns of one hearing are one card, counted, before paging;
// (c) a committee title says the committee once.
// Fixtures only: the Worker's choices are pure functions (src/search-passages.ts)
// and the card is drawn by the page's own renderResults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

// OPAX_PORTAL_DIR points at another copy of portal/ (a revert check).
const root = process.env.OPAX_PORTAL_DIR ? pathToFileURL(process.env.OPAX_PORTAL_DIR.replace(/\/?$/, '/')) : new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const worker = read('src/index.ts');
const appText = read('public/app.js');
const passages = await import(new URL('src/search-passages.ts', root).href).catch(() => ({}));

const SPEAKER = 'Ada Quill';
const COMMITTEE = 'Finance and Public Administration Legislation Committee';
const STORED = `${COMMITTEE} - ${COMMITTEE} 27/05/2026 Estimates PRIME MINISTER AND CABINET PORTFOLIO Australian Public Service Commission`;
const LABEL = 'Senator ADA QUILL:';
const SPOKEN = 'How many agencies met the reporting target last year, and what will the commission do about those that did not?';

test('a speaker search scores passages on no words, and a quoted or worded query keeps its terms', () => {
  const { passageTerms } = passages;
  assert.deepEqual(passageTerms(SPEAKER, SPEAKER), [], 'the speaker\'s own name is not a scoring term');
  assert.deepEqual(passageTerms(' ada  QUILL ', SPEAKER), []);
  assert.deepEqual(passageTerms(`"${SPEAKER}"`, SPEAKER), [], 'nor when the person page quotes it');
  assert.deepEqual(passageTerms('housing supply', SPEAKER), ['housing', 'supply'], 'a real query is untouched');
  assert.deepEqual(passageTerms('Ada Quill housing', SPEAKER), ['ada', 'quill', 'housing'], 'the name with more words is a real query');
  assert.deepEqual(passageTerms(SPEAKER, null), ['ada', 'quill'], 'no speaker filter, no change');
  assert.deepEqual(passageTerms('"reporting target" of agencies', null), ['reporting target']);
});

test('the passage shown is never the speaker label while the record has words', () => {
  const { isSpeakerLabel, pickPassage, passageTerms } = passages;
  // The record as retrieval returns it: the label paragraph ranks first.
  const paragraphs = [{ text: LABEL, score: 0.91 }, { text: SPOKEN, score: 0.42 }, { text: 'Thank you.', score: 0.2 }];
  assert.equal(pickPassage(paragraphs, passageTerms(SPEAKER, SPEAKER)).text, SPOKEN, 'a speaker search shows the best paragraph with words');
  // Real committee text carries the hearing header above the label: still a label, and still passed over.
  const headed = [{ text: `[Finance and Public Administration Legislation Committee 27/05/2026 Estimates PRIME MINISTER AND CABINET PORTFOLIO Australian Public Service Commission] ${LABEL}`, score: 0.95 }, { text: SPOKEN, score: 0.4 }];
  assert.equal(pickPassage(headed, []).text, SPOKEN);
  assert.equal(pickPassage(headed.slice(0, 1), []).text, '', 'a record with nothing but its header and label has no passage');
  // Even scored on the name (an unfiltered search for it), the label is passed over.
  assert.equal(pickPassage(paragraphs, ['ada', 'quill']).text, SPOKEN);
  // A real query still finds its words and where they start.
  const hit = pickPassage(paragraphs, ['reporting target']);
  assert.equal(hit.text, SPOKEN);
  assert.equal(hit.at, SPOKEN.toLowerCase().indexOf('reporting target'));
  assert.equal(hit.score, 0.42);
  assert.equal(pickPassage([{ text: LABEL, score: 0.91 }, { text: 'I have three questions for the department:', score: 0.3 }], []).text, 'I have three questions for the department:');
  // Only labels were matched: no passage (apps and MCP get an empty snippet), and the
  // label's score keeps the record's rank.
  assert.deepEqual(pickPassage([{ text: LABEL, score: 0.9 }, { text: 'CHAIR:', score: 0.4 }], ['ada', 'quill']), { text: '', score: 0.9, at: -1 });
  assert.deepEqual(pickPassage([], ['x']), { text: '', score: 0, at: -1 });
  // The Worker uses both, and old cached windows are retired.
  assert.match(worker, /const queryTerms = passageTerms\(q, url\.searchParams\.get\('speaker'\)\)/);
  assert.match(worker, /pickPassage\(passages, queryTerms\)/);
  assert.equal(worker.split('passage-v5-no-label').length - 1, 2, 'the page key and the window key both moved on');
  assert.doesNotMatch(worker, /split-speakers-passage-v[34]-/);
});

const row = (n, extra = {}) => ({ kind: 'speech', chamber: 'senate_committee', title: `${SPEAKER} — ${STORED} — 2026-05-27`, date: '2026-05-27', slug: `speech-${n}`, score: 1 / (10 + n), ...extra });

test('the turns of one hearing collapse into its best-ranked card, with a count', () => {
  const { collapseHearings } = passages;
  const other = row(3, { title: `${SPEAKER} — Environment and Communications Legislation Committee - Estimates — 2026-05-27` });
  const nextDay = row(4, { date: '2026-05-28' });
  const chamberSpeech = row(5, { chamber: 'senate' }), chamberSpeechAgain = row(6, { chamber: 'senate' });
  const division = { kind: 'division', chamber: 'senate_committee', title: row(0).title, date: '2026-05-27', slug: 'division-1' };
  const stub = { kind: 'donor', id: 7, score: 0.05 };
  const first = row(0), rows = [first, row(1), stub, row(2), other, nextDay, chamberSpeech, chamberSpeechAgain, division, division];
  const out = collapseHearings(rows);
  assert.deepEqual(out.map((r) => r.slug || r.kind), ['speech-0', 'donor', 'speech-3', 'speech-4', 'speech-5', 'speech-6', 'division-1', 'division-1']);
  assert.equal(out[0], first, 'the kept row is the same object: paged catalogue rows are held by identity');
  assert.equal(out[0].hearing_passages, 3, 'three turns, one card');
  assert.equal(out[1], stub);
  for (const r of out.slice(1)) assert.equal(r.hearing_passages, undefined, `${r.slug || r.kind}: a card for one record carries no count`);
  // In the Worker: after the relevance sort, before the window is cut and
  // before totals, years and pages are counted; never for suggestions.
  const fn = worker.slice(worker.indexOf('async function apiUnifiedSearch('), worker.indexOf('\n}\n', worker.indexOf('async function apiUnifiedSearch(')));
  const sorted = fn.indexOf("combined.sort((a, b) => compareSearchResults(a, b, 'relevance'))");
  const collapsed = fn.indexOf('const cards = options.suggest ? combined : collapseHearings(combined)');
  const cut = fn.indexOf('diverse.slice(0, options.suggest ? 9 : 200)');
  assert.ok(sorted > 0 && collapsed > sorted && cut > collapsed, 'sort, then collapse, then the 200-row window');
  assert.match(fn, /\}\) : cards\n/, 'the window is cut from the collapsed list');
  assert.ok(fn.indexOf('total: rows.length') > cut && fn.indexOf('const pageCount = Math.max(1, Math.ceil(rows.length / per))') > cut, 'totals and pages count cards');
});

// The page's own functions, run on fixture rows.
const source = ts.createSourceFile('app.js', appText, ts.ScriptTarget.Latest, true);
const wanted = ['renderResults', 'publisherUrl', 'registerPassage', 'reportSourceLink', 'safeUrl', 'refreshSearchPassageFolds', 'highlightHTML', 'cleanPassage', 'committeeShortTitle', 'committeeResultTitle', 'committeeHouse'];
const labelBlock = (text) => text.slice(text.indexOf('// speaker-label:begin'), text.indexOf('// speaker-label:end'));
const declarations = labelBlock(appText) + '\n' + source.statements.filter((n) => ts.isFunctionDeclaration(n) && wanted.includes(n.name?.text)).map((n) => n.getText(source)).join('\n');
function page(rows, overrides = {}) {
  const document = new JSDOM('<ul id="search-results"></ul>').window.document;
  const esc = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const titleSubject = (r) => String(r.title).split(' — ').slice(1, -1).join(' — ');
  const ctx = { URL, document, esc, $: (id) => document.getElementById(id), entityHrefAttr: (href) => `href="${href}"`,
    isCommitteeChamber: (chamber) => /committee/.test(String(chamber || '').toLowerCase()),
    subjectHash: (_kind, name) => '/subject/' + name, STATE_NAMES: { federal: 'Federal' }, TOPICS: {},
    titleSubject, displayTitle: (r) => titleSubject(r) || r.title, isMultiSpeaker: () => false, isUnattributed: () => false,
    speechIdentityHTML: (r) => esc(r.speaker), partyChipHTML: (s) => esc(s), machineLabelHTML: () => '', machineNoticeHTML: () => '', syncSearchBriefsNotice: () => {}, excerptNoticeHTML: () => '',
    recordTypeLink: () => '<a href="/ask?view=search&kind=speech">Speech</a>', fmtDate: (s) => s, billNoteHTML: (s) => esc(s),
    searchReadMode: 'passages', lastSearch: { briefs: {}, query: '', filters: { speaker: SPEAKER } },
    requestAnimationFrame: (callback) => callback(), searchResultHref: (r) => r.href, loadPhotoMap: async () => {}, decorateMetaPortraits: () => {}, ...overrides };
  const api = runInNewContext(`${declarations};({${wanted.filter((name) => declarations.includes(`function ${name}(`)).join(',')}})`, ctx);
  api.renderResults(rows);
  return { document, api };
}
const card = (extra = {}) => ({ kind: 'speech', chamber: 'senate_committee', state: 'federal', speaker: SPEAKER, slug: 'speech-1', resource: 'r1', title: `${SPEAKER} — ${STORED} — 2026-05-27`, date: '2026-05-27', snippet: SPOKEN, topics: [], ...extra });

test('a committee card names the committee once, says how many passages it stands for, and draws no bare label', () => {
  const { document, api } = page([
    card({ hearing_passages: 3 }),
    card({ slug: 'speech-2', title: `${SPEAKER} — Economics References Committee - Economics References Committee 12/03/2026 Inquiry into supermarket prices — 2026-03-12`, date: '2026-03-12', snippet: LABEL }),
    card({ slug: 'speech-3', chamber: 'senate', title: `${SPEAKER} — Matters of Public Importance - Housing — 2026-02-04`, date: '2026-02-04', hearing_passages: 1 }),
  ]);
  const [estimates, inquiry, chamber] = [...document.querySelectorAll('#search-results > li')];
  const title = (li) => li.querySelector('a.result-title').textContent;
  // (c) Estimates: the existing short form. No committee said twice.
  assert.equal(title(estimates), 'Estimates · Finance and Public Administration Committee · Australian Public Service Commission');
  assert.equal(title(inquiry), 'Economics References Committee - 12/03/2026 Inquiry into supermarket prices', 'an inquiry keeps its name, with the committee once');
  for (const li of [estimates, inquiry]) assert.equal(title(li).split('Committee').length - 1, 1, title(li));
  assert.equal(title(chamber), 'Matters of Public Importance - Housing', 'a chamber speech title is untouched');
  assert.equal(estimates.querySelector('a.result-title').getAttribute('href'), '/doc/speech-1', 'the card still opens its record');
  // (b) The count, in plain words, in the quiet meta line; absent for one passage.
  assert.match(estimates.querySelector('.ui-row-meta').textContent, /Senate committee evidence · Federal · 3 passages from this hearing$/);
  for (const li of [inquiry, chamber]) assert.doesNotMatch(li.textContent, /passages? from this hearing/);
  // (a) A passage with words is shown whole; a bare label is not shown at all.
  assert.equal(estimates.querySelector('.search-result-text').textContent, SPOKEN);
  assert.equal(inquiry.querySelector('.search-result-text').textContent, 'Open the speech to read the passage.', 'no empty paragraph: the card says where the words are');
  // The mentions list on person and donor pages draws the same line in place
  // of an empty paragraph.
  const mentions = appText.slice(appText.indexOf('async function subjectMentions('), appText.indexOf('\n}', appText.indexOf('async function subjectMentions(')));
  const paragraph = /<p class="snippet">\$\{esc\((.+?)\)\}<\/p>/.exec(mentions)?.[1] || '';
  const drawn = (r) => runInNewContext(`(${paragraph})`, { r, String, cleanPassage: api.cleanPassage });
  assert.equal(drawn({ kind: 'speech', snippet: '' }), 'Open the speech to read the passage.', 'a mention with no passage is not an empty paragraph');
  assert.equal(drawn({ kind: 'speech', snippet: '  ' }), 'Open the speech to read the passage.');
  assert.equal(drawn({ kind: 'press_release', snippet: '' }), 'Open the record to read the passage.');
  assert.equal(drawn({ kind: 'speech', snippet: SPOKEN }), SPOKEN, 'a mention with a passage is unchanged');
  assert.equal(drawn({ kind: 'speech', snippet: 'x'.repeat(300) }).length, 220);
  // The mention is cleaned like every other passage: no header, no banner, and a bare label is the fallback.
  assert.equal(drawn({ kind: 'speech', snippet: `[A Committee 27/05/2026 Estimates] ${LABEL} ${SPOKEN}` }), SPOKEN.slice(0, 220));
  assert.equal(drawn({ kind: 'speech', snippet: `[A Committee 27/05/2026 Estimates] ${LABEL}` }), 'Open the speech to read the passage.');
  assert.equal(api.cleanPassage(`${LABEL} ${SPOKEN}`), SPOKEN, 'a label with words after it still gives the words');
  assert.equal(api.cleanPassage('Chair of the committee said: yes.'), 'Chair of the committee said: yes.');
  // Briefs mode: "From the record" is said before a passage, never before the fallback line.
  assert.match(appText, /searchReadMode === "briefs" && passageText \? `<span class="visually-hidden">From the record: <\/span>` : ""/);
  assert.equal(api.cleanPassage('Senator Quill asked the following question:'), 'Senator Quill asked the following question:', 'a sentence that ends in a colon is not a label');
});

// One definition of a speaker label, in the Worker and on the page.
const LABELS = [
  LABEL, 'Senator Quill:', 'CHAIR:', 'ACTING CHAIR:', 'ACTING CHAIR (Senator Example):', 'Ms Barrett (Fremantle):', 'The Hon. Jo Example MP:',
  // These were labels at 5e2db4d19 and must stay labels.
  'Mr ALBANESE (Grayndler—Prime Minister) (14:02):', 'Commissioner Kershaw:', 'General Campbell:', 'Air Chief Marshal Binskin:',
  'The PRESIDENT:', 'The SPEAKER:', 'Dr de Brouwer:',
  // Ranks, offices and name particles.
  'Lieutenant General Example:', 'Vice Admiral Example:', 'Brigadier Example:', 'Deputy Commissioner Example:', 'The DEPUTY PRESIDENT:', 'The DEPUTY SPEAKER (Ms Example):',
  'Mr van der Example:', 'Senator Di Example:', 'Ms Le Example (Example—Minister for Examples) (10:15):',
  // Real committee text: the hearing header, then the label.
  `[Finance and Public Administration Legislation Committee - Finance and Public Administration Legislation Committee 27/05/2026 Estimates PRIME MINISTER AND CABINET PORTFOLIO Australian Public Service Commission] ${LABEL}`,
  '[Rural and Regional Affairs and Transport Legislation Committee 28/05/2026 Estimates AGRICULTURE, FISHERIES AND FORESTRY PORTFOLIO Meat & Livestock Australia Limited] Senator CANAVAN:',
];
const NOT_LABELS = [
  'Senator Smith: thank you', 'I have three questions for the department:', 'Senator Quill asked the following question:', SPOKEN, `${LABEL} ${SPOKEN}`,
  'I have three questions: first, the target.', 'Thank you.', 'General business was then called on:', 'The president of the board said:',
];

test('server and page agree on what a speaker label is', () => {
  // The two copies of the definition are the same text.
  const normal = (block) => block.split('\n').map((line) => line.trim()).join('\n');
  const server = labelBlock(read('src/search-passages.ts')), client = labelBlock(appText);
  assert.ok(server.length > 400 && client.length > 400, 'both copies are present');
  assert.equal(normal(client), normal(server), 'public/app.js and src/search-passages.ts hold one definition');
  const { api } = page([]);
  for (const label of LABELS) {
    assert.equal(passages.isSpeakerLabel(label), true, `server: a label: ${label}`);
    assert.equal(api.cleanPassage(label), '', `page: a label: ${label}`);
  }
  for (const words of NOT_LABELS) {
    assert.equal(passages.isSpeakerLabel(words), false, `server: not a label: ${words}`);
    assert.notEqual(api.cleanPassage(words), '', `page: not a label: ${words}`);
  }
  // The same table through the Worker's choice of passage: a label never beats words.
  for (const label of LABELS) assert.equal(passages.pickPassage([{ text: label, score: 0.99 }, { text: SPOKEN, score: 0.1 }], []).text, SPOKEN, label);
});

test('a short search match can still open a longer speech, without fading the match or prefetching it', async () => {
  const calls = [];
  const { document } = page([
    card({ snippet: 'On housing.', word_count: 3095 }),
    card({ snippet: 'On housing.', word_count: 2 }),
    card({ snippet: '… On housing.' }),
    card({ snippet: 'On housing.', word_count: 3095, excerpt: true }),
    card({ snippet: 'On housing.', word_count: 3095, href: '/doc/speech-1' }),
  ], { api: async path => { calls.push(path); return { text: 'First paragraph.\n\nOn housing. <img src=x>' }; },
    lastSearch: { briefs: {}, query: 'housing', filters: {} } });
  const [open, complete, clipped, excerpt, catalog] = document.querySelectorAll('.search-passage-more');
  assert.equal(open.hidden, false);
  assert.equal(clipped.hidden, false);
  assert.ok(complete.hidden && excerpt.hidden && catalog.hidden);
  const text = document.getElementById(open.getAttribute('aria-controls'));
  const original = text.innerHTML;
  assert.equal(text.classList.contains('is-collapsed'), false);
  assert.equal(text.querySelector('mark').textContent, 'housing');
  assert.equal(calls.length, 0);
  await open.onclick();
  assert.equal(open.getAttribute('aria-expanded'), 'true');
  assert.match(text.textContent, /First paragraph/);
  assert.equal(text.querySelectorAll('img, .search-result-text').length, 0);
  assert.equal(text.querySelector('mark').textContent, 'housing');
  await open.onclick();
  assert.equal(text.innerHTML, original);
  assert.equal(text.classList.contains('is-collapsed'), false);
  assert.deepEqual(calls, ['/api/resource/speech-1']);
});

test('closing while loading keeps the passage closed and reopening reuses the speech across resizes', async () => {
  let resolve, calls = 0;
  const { document, api } = page([card({ snippet: 'The passage.', word_count: 100 })], {
    api: () => { calls++; return new Promise(done => { resolve = done; }); },
  });
  const button = document.querySelector('.search-passage-more');
  const text = document.querySelector('.search-result-text');
  const opening = button.onclick();
  assert.equal(text.getAttribute('aria-busy'), 'true');
  await button.onclick();
  api.refreshSearchPassageFolds();
  resolve({ text: 'All the words. The passage.' });
  await opening;
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(text.textContent, 'The passage.');
  assert.equal(text.hasAttribute('aria-busy'), false);
  await button.onclick();
  assert.equal(text.textContent, 'All the words. The passage.');
  assert.equal(calls, 1);
});

test('a failed full speech load keeps the highlighted passage and offers a retry', async () => {
  let calls = 0;
  const { document } = page([card({ snippet: 'On housing.', word_count: 100 })], {
    lastSearch: { briefs: {}, query: 'housing', filters: {} },
    api: async () => { if (++calls === 1) throw new Error('offline'); return { text: 'A speech on housing.' }; },
  });
  const button = document.querySelector('.search-passage-more');
  await button.onclick();
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(document.querySelector('mark').textContent, 'housing');
  assert.match(document.querySelector('[role=status]').textContent, /try again/i);
  await button.onclick();
  assert.equal(document.querySelector('.search-result-text').textContent, 'A speech on housing.');
  assert.equal(document.querySelector('[role=status]').textContent, '');
});

test('clamped briefs, limited excerpts and catalogue rows only unfold their own content', async () => {
  const calls = [];
  const { document, api } = page([
    card({ word_count: 300 }),
    card({ resource: 'limited', excerpt: true, word_count: 300 }),
    card({ href: '/doc/speech-1' }),
  ], { searchReadMode: 'briefs', lastSearch: { briefs: { r1: 'This is the brief.' }, filters: {} },
    api: async path => { calls.push(path); } });
  for (const text of document.querySelectorAll('.search-result-text')) {
    assert.equal(text.nextElementSibling.hidden, true);
    Object.defineProperty(text, 'scrollHeight', { value: 300 });
  }
  api.refreshSearchPassageFolds();
  const buttons = [...document.querySelectorAll('.search-passage-more')];
  assert.deepEqual(buttons.map(b => b.textContent), ['Read full brief', 'Read excerpt', 'Read more']);
  for (const b of buttons) {
    assert.equal(b.hidden, false);
    await b.onclick();
    assert.equal(b.previousElementSibling.classList.contains('is-collapsed'), false);
    await b.onclick();
    assert.equal(b.previousElementSibling.classList.contains('is-collapsed'), true);
  }
  assert.deepEqual(calls, []);
});

test('report results link to the cited page, keep evidence and avoid repeating a title as a passage', () => {
  const title = 'Agency annual report', href = '/report/annual-report-example';
  const report = { kind: 'report', title, href, snippet: title, source_url: 'https://agency.gov.au/publications?year=2026&edition=2' };
  const quote = 'The commission received 2,428 referrals.';
  const pdf = 'https://agency.gov.au/report.PDF#page=51';
  const { document } = page([
    report,
    { ...report, snippet: quote, source_url: pdf, citation: { url: pdf, page: 51 } },
    { ...report, source_url: 'https://opax.com.au/report/example' },
    { ...report, source_url: 'javascript:invalid' },
  ], { lastSearch: { query: 'agency', filters: {} } });
  const [listing, cited, self, invalid] = document.querySelectorAll('#search-results > li');
  assert.equal(listing.querySelector('a.result-title').getAttribute('href'), href);
  assert.equal(listing.querySelector('.result-title mark').textContent, 'Agency');
  assert.equal(listing.querySelector('.snippet, .search-passage-more'), null);
  assert.equal(listing.querySelector('.ui-source-link').href, report.source_url);
  assert.equal(cited.querySelector('.snippet').textContent, quote);
  const source = cited.querySelector('.ui-source-link');
  assert.equal(source.href, pdf);
  assert.match(source.textContent, /PDF.*page 51/);
  assert.ok(source.getAttribute('aria-label').includes(title));
  assert.equal(source.target, '_blank');
  assert.ok(source.relList.contains('noopener'));
  for (const row of [self, invalid]) assert.equal(row.querySelector('.ui-source-link'), null);
});

test('register results separate the profile from the cited page and label whose interest changed', () => {
  const row = { kind: 'interest', title: 'Example — addition', href: '/declared?person=Example&pid=123',
    url: 'https://register.example/statement/48#page=14', snippet: 'New interest. spouse. addition.' };
  const { document } = page([row, { ...row, href: row.url, snippet: 'Other interest. . statement.' },
    { ...row, url: 'javascript:alert(1)', snippet: 'Third interest. children. deletion.' }]);
  const [first, second, third] = document.querySelectorAll('li');
  assert.equal(first.querySelector('.result-title').getAttribute('href'), row.href);
  assert.equal(first.querySelector('.ui-source-link')?.href, row.url);
  assert.match(first.querySelector('.ui-source-link').textContent, /page 14/);
  assert.match(first.querySelector('.snippet').textContent, /Spouse or partner/);
  assert.equal(second.querySelector('.ui-source-link'), null);
  assert.equal(second.querySelector('.snippet').textContent, 'Other interest');
  assert.equal(third.querySelector('.ui-source-link'), null);
  assert.match(third.querySelector('.snippet').textContent, /Dependent children/);
});
