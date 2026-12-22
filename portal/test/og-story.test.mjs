// The story slides (src/story.ts): a daily edition drawn as an Instagram
// carousel, one 1080x1350 JPEG per slide. The trees are rendered for real here
// (satori + resvg in Node, the fonts from public/fonts/og) so a layout that
// satori cannot lay out fails in the suite, not in the Worker. Then the route,
// with the rasteriser stubbed and a stored edition in a fake D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
import satori, { init as initSatori } from 'satori/wasm';
import initYoga from 'yoga-wasm-web';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { encode, decode } from 'jpeg-js';

const portal = new URL('../', import.meta.url);
const built = await build({ entryPoints: [new URL('src/og.ts', portal).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
const { storySlideTree, portraitTree, cardTree, OG_FONT_FILES, PORTRAIT_WIDTH, PORTRAIT_HEIGHT } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const storyMod = await build({ entryPoints: [new URL('src/story.ts', portal).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
const { validStory, photosFor, photoFor, STORY_VERSION } = await import('data:text/javascript;base64,' + Buffer.from(storyMod.outputFiles[0].text).toString('base64'));

const yoga = await initYoga(readFileSync(new URL('node_modules/yoga-wasm-web/dist/yoga.wasm', portal)));
initSatori(yoga);
await initWasm(readFileSync(new URL('node_modules/@resvg/resvg-wasm/index_bg.wasm', portal)));
const fonts = OG_FONT_FILES.map(f => ({ name: f.name, weight: f.weight, style: f.style, data: readFileSync(new URL(`public/fonts/og/${f.file}`, portal)) }));
const uri = p => `data:image/jpeg;base64,${readFileSync(new URL(p, portal)).toString('base64')}`;
const photo = uri('public/social/photos/senate-chamber.jpg');
const inset = uri('public/photos/jpg/10352.jpg');
const credit = 'Photo: JJ Harrison, CC BY-SA 3.0, via Wikimedia Commons';

async function renderJpeg(slide, images = {}) {
  const svg = await satori(storySlideTree(slide, images), { width: PORTRAIT_WIDTH, height: PORTRAIT_HEIGHT, fonts });
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: PORTRAIT_WIDTH } });
  const rendered = r.render();
  try { return new Uint8Array(encode({ data: rendered.pixels, width: rendered.width, height: rendered.height }, 90).data); } finally { rendered.free(); r.free(); }
}

const slides = {
  cover: { type: 'cover', kicker: 'Bill · Treasury portfolio', title: 'A framework for moving cash', line: 'Cash Distribution Framework Bill 2026. Royal Assent 26 Aug 2026.', photo: 'senate-chamber', alt: 'The Senate chamber. A framework for moving cash.' },
  coverInset: { type: 'cover', kicker: 'Parliamentarian · Kennedy, Qld', title: 'Bob Katter', line: 'Katter’s Australian Party · House of Representatives · records 2000 to 2026', photo: 'parliament-house-flagpole', inset: '10352', insetCredit: 'Portrait: Parliament of Australia via OpenAustralia', alt: 'Parliament House with a portrait of Bob Katter.' },
  coverBare: { type: 'cover', kicker: 'Grant award · Geelong, Vic', title: 'Windsor Park, rebuilt', line: '$4 million from the Commonwealth to the City of Greater Geelong.', photo: null, alt: 'Windsor Park, rebuilt.' },
  number: { type: 'number', kicker: 'The award', title: 'What the record says', lines: ['Community Development Grants · Department of Infrastructure', 'Agreement from 12 Feb 2019 · Award GA34203'], value: '$11.3m', label: 'to The Trustee for the Qantas Foundation Memorial Trust', alt: 'The award: $11.3 million.' },
  picture: { type: 'picture', kicker: 'The purpose', title: 'What it was for', photo: 'senate-chamber', quote: '“Construct an airpark roof over four aircraft at the Qantas Founders Museum, Longreach, Qld”', lines: ['Category: Regional Development · Financial year 2018-19'], alt: 'What it was for.' },
  bars: { type: 'bars', kicker: 'What he talks about', title: 'Most common topic labels', lines: [], items: [{ label: 'Agriculture', pct: 27 }, { label: 'Mining & energy', pct: 19 }, { label: 'Climate & environment', pct: 16 }], note: 'Shares of labelled speeches; a speech can carry several labels.', alt: 'Topic labels.' },
  ledger: { type: 'ledger', kicker: 'The same trust', title: 'Three awards, two departments', lines: [], rows: [{ c1: '2017-18', c2: 'Protecting National Historic Sites · Climate Change, Energy, the Environment and Water', amount: '$77,770' }, { c1: '2018-19', c2: 'Airpark roof over four aircraft · Infrastructure', amount: '$11,300,000' }], total: { label: 'In the record', amount: '$11,729,541' }, alt: 'Three awards.' },
  timeline: { type: 'timeline', kicker: 'How it moved', title: 'Fifty-five days', lines: [], events: [{ date: '2 Jul 2026', text: 'Introduced in the House of Representatives' }, { date: '26 Aug 2026', text: 'Royal Assent · Act C2026A00069' }], alt: 'How it moved.' },
  division: { type: 'division', kicker: 'The only recorded division', title: 'Limiting debate, 34 to 26', ayes: 34, noes: 26, ayeParties: [['Labor', 24], ['Greens', 9], ['Independent', 1]], noParties: [['Liberal', 19], ['LNP', 3], ['One Nation', 3], ['Nationals', 1]], line: 'Senate, 20 Aug 2026. Party split from They Vote For You.', alt: 'The division.' },
  list: { type: 'list', kicker: 'What it does', title: 'In three sentences', items: ['The bill would create a legal framework for regulating cash distribution services in Australia.', 'The ACCC and the RBA would administer the framework.', 'The bill would commence the day after Royal Assent.'], note: 'Written by a model from the explanatory memorandum; not the record.', alt: 'What it does.' },
  source: { type: 'source', kicker: 'Check it', title: 'Every figure links to its record', rows: ['GrantConnect award GA34203, Department of Finance, CC BY 3.0 AU', 'A published award value, not evidence of payments received'], url: 'opax.com.au/money/grants/federal/recipient/abn:97694995462?award=GA34203', alt: 'Check it.' },
};

// Flatten an element tree in document order; children are a string, one element or an array.
function walk(el, out = []) {
  if (!el || typeof el !== 'object') return out;
  out.push(el);
  const kids = el.props?.children;
  for (const k of Array.isArray(kids) ? kids : kids === undefined ? [] : [kids]) if (k && typeof k === 'object') walk(k, out);
  return out;
}
const texts = el => walk(el).map(n => n.props?.children).filter(c => typeof c === 'string');
const images = el => walk(el).filter(n => n.type === 'img');

test('every slide type renders as a 1080x1350 JPEG', async () => {
  for (const [name, slide] of Object.entries(slides)) {
    const imgs = slide.type === 'cover' && slide.photo ? { photo, credit, inset: slide.inset ? inset : null, insetCredit: slide.insetCredit } : slide.type === 'picture' ? { photo, credit } : {};
    const jpeg = await renderJpeg(slide, imgs);
    assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], `${name} is a JPEG`);
    const { width, height } = decode(jpeg, { useTArray: true, tolerantDecoding: true, maxMemoryUsageInMB: 512 });
    assert.deepEqual([width, height], [1080, 1350], `${name} is portrait`);
  }
});

test('the cover draws the photograph as a full-width band with the credit and a swipe cue; without one it is the engraving card', () => {
  const tree = storySlideTree(slides.cover, { photo, credit });
  const band = images(tree).find(n => n.props.src === photo);
  assert.ok(band, 'the photograph is drawn'); assert.equal(band.props.width, 1080); assert.equal(band.props.height, 960); assert.equal(band.props.style.objectFit, 'cover'); assert.match(String(band.props.style.maskImage), /^linear-gradient\(to bottom/, 'the photograph is feathered into the navy by a mask');
  assert.ok(walk(tree).some(n => typeof n.props?.style?.backgroundImage === 'string' && n.props.style.backgroundImage.startsWith('linear-gradient')), 'the wash runs into the navy');
  assert.ok(texts(tree).includes(credit.replace(/,?\s*via Wikimedia Commons/i, '')), 'the credit line is on the footer, author and licence only');
  assert.ok(texts(tree).some(t => t.includes('Swipe')), 'the swipe cue');
  assert.ok(!texts(tree).includes(slides.cover.alt), 'alt text is never drawn');
  const bare = storySlideTree(slides.coverBare, {});
  assert.equal(images(bare).find(n => n.props.width === 1080), undefined, 'no band without a photograph');
  assert.ok(images(bare).some(n => n.props.width === 520), 'the engraving stands in');
  assert.ok(!texts(bare).some(t => t.startsWith('Photo:')), 'no credit for no photograph');
  const withInset = storySlideTree(slides.coverInset, { photo, credit, inset, insetCredit: slides.coverInset.insetCredit });
  const face = images(withInset).find(n => n.props.src === inset);
  assert.ok(face, 'the portrait inset'); assert.equal(face.props.width, 300);
  assert.ok(texts(withInset).some(t => t.includes('Portrait: Parliament of Australia')), 'both credits');
});

test('a cover whose line is a summary sentence draws one small "Machine-written summary" line directly under it, at both export sizes', async () => {
  const noted = { ...slides.cover, line: 'This bill would create a legal framework for regulating cash distribution services in Australia. Introduced 2 Jul 2026; before parliament.', note: 'Machine-written summary' };
  for (const [format, images] of [['feed', { photo, credit }], ['story', { photo, credit }], ['feed', {}]]) {
    const tree = storySlideTree(noted, images, format), nodes = walk(tree);
    const lines = nodes.filter(n => n.props?.children === 'Machine-written summary');
    assert.equal(lines.length, 1, format + ': drawn once');
    // It is the node straight after the cover line, among the same parent's children: under the line, above the footer.
    const parent = nodes.find(n => Array.isArray(n.props?.children) && n.props.children.includes(lines[0]));
    const kids = parent.props.children.filter(Boolean), at = kids.indexOf(lines[0]);
    assert.ok(at > 0 && typeof kids[at - 1].props.children === 'string' && kids[at - 1].props.children.startsWith('This bill would create'), format + ': directly under the cover line');
    // Smaller and quieter than the line it sits under, in the same column, one row.
    assert.ok(lines[0].props.style.fontSize < kids[at - 1].props.style.fontSize, format);
    assert.equal(lines[0].props.style.width, kids[at - 1].props.style.width);
    assert.ok(lines[0].props.style.marginTop <= 16);
    // The whole slide still renders at the real export size.
    if (format === 'feed') { const jpeg = decode(await renderJpeg(noted, images)); assert.deepEqual([jpeg.width, jpeg.height], [1080, 1350]); }
  }
  // A cover with no note (a member, a grant, an edition stored before this) draws no such line.
  for (const slide of [slides.cover, slides.coverInset, slides.coverBare, { ...slides.cover, note: null }, { ...slides.cover, note: '  ' }]) assert.ok(!texts(storySlideTree(slide, { photo, credit })).some(t => t.includes('Machine-written')), slide.title);
  assert.ok(validStory([noted, slides.number, slides.source]), 'a noted cover is a valid story');
});

test('a long cover sentence gives way to the bill\'s standing: the status and its date stay on the slide', async () => {
  const sentence = 'This bill is part of a package that creates the Australian Tertiary Education Commission as the main oversight body for the higher education system.';
  for (const status of ['Passed 1 Apr 2026.', 'Royal Assent 27 Aug 2026.', 'Introduced 7 Sep 2026; before parliament.']) {
    const long = { ...slides.cover, line: `${sentence} ${status}`, note: 'Machine-written summary' };
    for (const [format, images] of [['feed', { photo, credit }], ['story', { photo, credit }], ['feed', {}]]) {
      const drawn = texts(storySlideTree(long, images, format)).find(t => t.startsWith('This bill is part'));
      assert.ok(drawn, format);
      assert.ok(drawn.endsWith(' ' + status), `${format}: the standing is whole and last: ${drawn}`);
      assert.ok(drawn.includes('… ' + status), 'the sentence is the part that is cut');
      assert.ok(drawn.length < long.line.length);
      assert.ok(sentence.startsWith(drawn.slice(0, drawn.indexOf('…'))), 'cut on a word, nothing reordered');
    }
    const jpeg = decode(await renderJpeg(long, { photo, credit })); assert.deepEqual([jpeg.width, jpeg.height], [1080, 1350]);
  }
  // A line that fits is drawn whole, exactly as before.
  const short = { ...slides.cover, line: 'It would move the reporting date. Passed 19 Aug 2026.', note: 'Machine-written summary' };
  assert.ok(texts(storySlideTree(short, { photo, credit })).includes(short.line));
  // A blank note draws no note line, so the cover is clipped the old way too: the switch follows what is drawn.
  const blank = texts(storySlideTree({ ...slides.cover, line: `${sentence} Passed 1 Apr 2026.`, note: '  ' }, { photo, credit })).find(t => t.startsWith('This bill is part'));
  assert.ok(blank.endsWith('…') && !blank.includes('Passed'), blank);
  // A cover with no note (every other kind of edition) is clipped from the end, as it always was.
  const plainLong = { ...slides.cover, line: `${sentence} ${sentence}` };
  const end = texts(storySlideTree(plainLong, { photo, credit })).find(t => t.startsWith('This bill is part'));
  assert.ok(end.endsWith('…'));
});

test('the engraving cover with a note holds every row of words at its height: a two-row title at its largest over a three-row line does not press the note into the line', async () => {
  // No photograph, a title that sets at 128 px on two rows, a kicker on two rows and a line on three: the tallest cover.
  const tall = { type: 'cover', kicker: 'Bill · Infrastructure, Transport, Regional Development, Communications, Sport and the Arts portfolio', title: 'Combatting Illicit Tobacco',
    line: 'This bill is part of a package that creates the Australian Tertiary Education Commission as the main oversight body for the higher education system. Passed 31 Mar 2026.', note: 'Machine-written summary', photo: null, alt: 'x' };
  const tree = storySlideTree(tall, {}), nodes = walk(tree);
  const headline = nodes.find(n => n.props?.children === 'Combatting Illicit Tobacco');
  const titleSize = headline.props.style.fontSize;
  assert.ok(titleSize >= 112 && titleSize <= 128, 'the case the fix is for: the title at the engraving cover\'s largest size, on two rows (' + titleSize + ' px)');
  const words = [nodes.find(n => typeof n.props?.children === 'string' && n.props.children.startsWith('Bill ·')), headline,
    nodes.find(n => typeof n.props?.children === 'string' && n.props.children.startsWith('This bill is part')), nodes.find(n => n.props?.children === 'Machine-written summary')];
  for (const node of words) { assert.ok(node); assert.equal(node.props.style.flexShrink, 0, 'a row of words is never squeezed: ' + String(node.props.children).slice(0, 30)); }
  // The engraving is drawn smaller, and its box is what gives way and is clipped if the rows run long.
  const engraving = images(tree).find(n => n.props.height === 364);
  assert.ok(engraving, 'the smaller engraving'); assert.equal(engraving.props.width, 400);
  const box = nodes.find(n => n.props?.children === engraving);
  assert.deepEqual([box.props.style.flexShrink, box.props.style.minHeight, box.props.style.overflow, box.props.style.marginTop], [1, 0, 'hidden', 40]);
  // The rows fit the body at the feed size with room to spare: their heights by the drawing's own measures.
  const rows = { kicker: 2, title: 2, line: 3 };
  const needed = rows.kicker * 32 * 1.35 + 22 + rows.title * titleSize * 1.08 + 30 + rows.line * 40 * 1.35 + 14 + 30 * 1.3 + 40 + 364;
  assert.ok(needed < 1017, 'about ' + Math.round(needed) + ' px of rows and engraving in a body of about 1,017 px');
  const jpeg = decode(await renderJpeg(tall, {})); assert.deepEqual([jpeg.width, jpeg.height], [1080, 1350]);
  // The same cover with no note is drawn exactly as it was: the full engraving and no held heights.
  const { note, ...bare } = tall;
  const plain = storySlideTree(bare, {});
  assert.ok(images(plain).some(n => n.props.width === 520 && n.props.height === 474));
  assert.ok(!walk(plain).some(n => n.props?.style?.flexShrink === 0), 'nothing held on a cover with no note');
  // And the photograph cover is untouched by this: its column has the room.
  assert.ok(!walk(storySlideTree(tall, { photo, credit })).some(n => n.props?.style?.flexShrink === 0));
});

// The renderer emits separate text nodes for words, currency signs and punctuation.
async function renderedRows(tree, format) {
  const height = format === 'feed' ? 1350 : 1920;
  const svg = await satori(tree, {width: 1080, height, fonts, embedFont: false});
  const rows = [];
  for (const [, attrs, text] of svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const y = Number(/\by="([^"]+)"/.exec(attrs)?.[1]);
    if (rows.at(-1)?.y === y) rows.at(-1).text += text;
    else rows.push({y, text});
  }
  return rows;
}

test('the bill picture shows the entire affected group between the credit and the footer', async () => {
  const message = 'The levy would affect holders of export licences under the Domestic Gas Reservation Act 2026';
  const detail = 'Speeches in the record: 12, beginning with Example Member on 17 Sep 2026.';
  const long = 'The amendment would affect registered providers, their staff and the organisations responsible for monitoring compliance with the new requirements, except providers already covered by a state scheme';
  const longest = long + ', employers and employees of approved organisations, education providers in rural and remote areas, members of the review panel and the bodies responsible for assessing applications';
  for (const [title, lines] of [[message, []], [long, [detail]], [longest, [detail]]]) {
    for (const format of ['feed', 'story']) {
      const slide = { ...slides.picture, kicker: 'Who it touches', title, lines, quote: null };
      const tree = storySlideTree(slide, {photo, credit}, format);
      assert.ok(texts(tree).includes(title), 'keep the last words visible');
      const rows = await renderedRows(tree, format);
      const label = rows.findIndex(r => r.text === 'WHO IT TOUCHES');
      const footer = rows.findIndex(r => r.text === 'OPAX.COM.AU');
      assert.ok(label > 0 && footer > label + 1);
      assert.match(rows[label - 1].text, /CC BY-SA 3.0/);
      assert.equal(rows.slice(label + 1, footer).map(r => r.text.trim()).join(' '), [title, ...lines].join(' '));
      assert.ok(rows[footer].y - rows[footer - 1].y >= 60, 'leave room above the footer');
      assert.ok(rows.every((r, i) => !i || r.y - rows[i-1].y >= 30), 'text lines stay separate');
    }
  }
});

test('a full awards ledger keeps the disclosure between the headline and the first row', async () => {
  const reference = 'Disclosed donor: University of Example Australia, AEC annual return · 2023-24 · https://transparency.aec.gov.au/';
  const slide = {
    ...slides.ledger, kicker: 'The same recipient', title: 'Forty awards, six departments', lines: [reference],
    rows: Array.from({length: 5}, (_, i) => ({
      c1: `202${i}-2${i + 1}`, c2: 'Autonomous learning for decision making in… · Australian Research Council', amount: `$${i + 1},480,000`,
    })),
    total: {label: '40 awards in the record', amount: '$98,832,873'},
  };
  for (const format of ['feed', 'story']) {
    const tree = storySlideTree(slide, {}, format);
    assert.ok(texts(tree).includes('Autonomous learning for decision making in…'));
    const parts = await renderedRows(tree, format);
    const start = parts.findIndex(p => p.text.startsWith('Disclosed'));
    const end = parts.findIndex(p => p.text.startsWith(slide.rows[0].c1));
    const disclosure = parts.slice(start, end);
    assert.equal(disclosure.map(p => p.text).join(''), reference);
    assert.ok(disclosure[0].y - parts[start - 1].y >= 40, format + ' has room below the title');
    assert.ok(parts[end].y - disclosure.at(-1).y >= 40, format + ' has room above the first award');
    const amounts = [...slide.rows, slide.total].map(r => parts.find(p => p.text.includes(r.amount))?.y);
    assert.ok(amounts.every((y, i) => Number.isFinite(y) && (!i || y - amounts[i - 1] >= 70)));
    assert.ok(parts.find(p => p.text === 'OPAX.COM.AU').y - amounts.at(-1) >= 50);
  }
});

test('the number slide sets the figure at the card statistic size; the ledger clips long text on a word', () => {
  const number = storySlideTree(slides.number);
  const value = walk(number).find(n => n.props?.children === '$11.3m');
  assert.equal(value.props.style.fontSize, 176); assert.equal(value.props.style.color, '#D9A84A');
  const ledger = storySlideTree(slides.ledger);
  const c2 = texts(ledger).find(t => t.startsWith('Protecting National'));
  assert.ok(c2.endsWith('…'), 'a long description is clipped to two lines');
  assert.ok(texts(ledger).includes('$11,729,541'));
});

// The address lines on a closing slide: bronze, bold, tracked, in document order.
const ctaLines = tree => walk(tree).filter(n => n.props?.style?.color === '#D9A84A' && n.props.style.fontWeight === 700 && n.props.style.letterSpacing === '0.01em' && typeof n.props.children === 'string');

test('the closing slide is the page address alone: no path line under it, no wordmark below it', () => {
  // A slide stored before STORY_VERSION 3 still carries the path the old drawing set in grey; it is not drawn.
  const legacy = { ...slides.source, url: 'opax.com.au/money/grants', path: 'federal → recipient ABN 97 694 995 462 → award GA34203' };
  for (const format of ['feed', 'story']) for (const slide of [slides.source, legacy]) {
    const tree = storySlideTree(slide, {}, format);
    const lines = ctaLines(tree);
    assert.equal(lines.map(n => n.props.children).join(''), slide.url, `${format}: the full address is drawn, in order`);
    assert.ok(!texts(tree).some(t => t.includes('federal ·') || t.includes('→') || t === slide.path), `${format}: no grey path line`);
    assert.ok(!texts(tree).includes('OPAX.COM.AU'), `${format}: no footer wordmark (the address carries the domain)`);
    const top = [].concat(tree.props.children).filter(n => n && typeof n === 'object');
    assert.ok(!texts(top.at(-1)).includes('OPAX.COM.AU') && ctaLines(top.at(-1)).length, `${format}: the slide ends on the address`);
    assert.ok(images(tree).some(n => n.props.width === 240 && n.props.style.position === 'absolute' && n.props.style.bottom === 64 + (format === 'story' ? 250 : 0)), `${format}: the engraving keeps the corner the wordmark held`);
    assert.ok(walk(tree).some(n => n.props?.style?.width === 120 && n.props.style.height === 1), `${format}: the short accent rule above the address stays`);
  }
  // Every carousel kind's address: broken only after a "/" or before a "?" or "&", never inside a name, and never smaller than 34px.
  for (const url of ['opax.com.au/subject/person/anthony-albanese', 'opax.com.au/subject/person/alex-example-3fa9c2d1', 'opax.com.au/bill/au-federal-r7537',
    'opax.com.au/money/grants/federal/recipient/abn:97694995462?award=GA34203-A1', 'opax.com.au/money/grants?jur=federal&program=GO3202',
    'opax.com.au/money/grants?jur=federal&largest=2026-09', 'opax.com.au/reports/climate']) {
    const lines = ctaLines(storySlideTree({ ...slides.source, url })).map(n => n.props);
    assert.equal(lines.map(p => p.children).join(''), url);
    assert.ok(lines.length <= 3, `${url}: at most three lines`);
    lines.slice(0, -1).forEach((p, i) => assert.ok(p.children.endsWith('/') || /^[?&]/.test(lines[i + 1].children), `${url}: breaks at a separator, not "${p.children}"`));
    assert.ok(lines.every(p => p.style.fontSize >= 34 && p.style.fontSize === lines[0].style.fontSize), `${url}: one size, 34px or more`);
  }
});

test('the Victorian CTA keeps the address-only design and the exact small authorisation outside its clipped body', () => {
  const line = 'Authorised by Jake Tracey, Noice Pty Ltd, Level 6, 608/343 Little Collins Street, Melbourne VIC 3000.';
  assert.equal(STORY_VERSION, 9, 'the new social artwork has its own cache key');
  const slide = {...slides.source, path: 'legacy path must not be drawn', authorisation: line};
  for (const format of ['feed', 'story']) {
    const tree = storySlideTree(slide, {}, format);
    assert.equal(ctaLines(tree).map(n => n.props.children).join(''), slide.url);
    assert.ok(!texts(tree).includes('OPAX.COM.AU'));
    assert.ok(!texts(tree).includes(slide.path));
    const footer = tree.props.children.filter(n => n && typeof n === 'object').at(-1);
    assert.equal(footer.props.children, line, 'authorisation is outside the clipped body');
    assert.equal(footer.props.style.fontSize, 22);
    assert.equal(footer.props.style.overflow, undefined);
  }
});

// A rule is a box no taller than a hairline band with a fill and nothing in it.
const isRule = n => n.type === 'div' && !n.props.children && Number(n.props.style?.height) <= 8 && Boolean(n.props.style?.background);
const counterText = el => texts(el).filter(t => /^\s*\d+\s*\/\s*\d+\s*$/.test(t));
const MARK = /^data:image\/svg\+xml;utf8,.*viewBox%3D%220%200%20176%20160%22/;

test('a slide carries the mark and nothing else up top: no counter, no header rule, no rule over the footer', () => {
  // The run position the route once passed is ignored if a caller still sends it.
  for (const format of ['feed', 'story']) for (const [name, slide] of Object.entries(slides)) {
    const imgs = slide.type === 'cover' && slide.photo ? { photo, credit } : slide.type === 'picture' ? { photo, credit } : {};
    const tree = storySlideTree(slide, { ...imgs, index: 2, total: 7 }, format);
    assert.deepEqual(counterText(tree), [], `${name} (${format}) draws no "n / N" counter`);
    const top = [].concat(tree.props.children).filter(n => n && typeof n === 'object');
    assert.deepEqual(top.filter(isRule), [], `${name} (${format}) has no header or footer rule`);
    const masthead = top.find(n => n.props.style?.position !== 'absolute' && n.type === 'div');
    const mark = images(masthead).find(n => MARK.test(n.props.src));
    assert.ok(mark, `${name} (${format}) keeps the logo`); assert.equal(mark.props.width, 110);
    assert.deepEqual(texts(masthead), [], `${name} (${format}): the mark stands alone`);
    const footer = top.at(-1);
    // The closing slide ends on the page address instead (its own test below); every other slide keeps the wordmark footer.
    if (slide.type !== 'source') assert.ok(texts(footer).includes('OPAX.COM.AU'), `${name} (${format}) ends on the wordmark`);
    assert.equal(footer.props.style.borderTop, undefined, `${name} (${format}) footer has no top border`);
  }
  // The ledger's total no longer closes on a rule that read as the footer's border.
  const total = walk(storySlideTree(slides.ledger)).find(n => texts(n).includes('$11,729,541') && n.props.style?.justifyContent === 'space-between');
  assert.ok(total.props.style.borderTop, 'the total is still set off from the rows');
  assert.equal(total.props.style.borderBottom, undefined, 'no rule under the total');
});

test('the share cards: the portrait card has no header rule or bronze band, and neither format draws a counter', () => {
  const card = { kicker: 'Grant recipient', title: 'Fifteen awards, five departments', lines: ['15 awards in the record'], stat: { value: '$11.7m', label: 'in the record' } };
  const portrait = portraitTree(card);
  const top = [].concat(portrait.props.children).filter(n => n && typeof n === 'object');
  assert.ok(images(top[0]).some(n => MARK.test(n.props.src)), 'the portrait card keeps the logo');
  assert.ok(!isRule(top[1]), 'no rule under the portrait masthead');
  assert.deepEqual(top.filter(isRule), [], 'no rule or band anywhere on the portrait card, the foot included');
  const foot = top.at(-1);
  assert.ok(texts(foot).includes('OPAX.COM.AU'), 'the portrait card ends on the wordmark');
  assert.match(foot.props.style.padding, / 52px /, 'the foot takes the band\'s 8px, so the wordmark does not move');
  assert.deepEqual(counterText(portrait), []);
  const landscape = cardTree(card);
  assert.deepEqual(counterText(landscape), [], 'the landscape card draws no counter');
  const landscapeTop = [].concat(landscape.props.children).filter(n => n && typeof n === 'object');
  assert.ok(isRule(landscapeTop.at(-1)) && landscapeTop.at(-1).props.style.height === 6, 'the landscape card keeps its bronze band');
});

test('validStory and the catalogue helpers guard what may be posted', () => {
  const story = [slides.cover, slides.number, slides.source];
  assert.ok(validStory(story));
  assert.equal(validStory([slides.number, slides.source]), false, 'must open with a cover');
  assert.equal(validStory([slides.cover, slides.number]), false, 'must close with the source');
  assert.equal(validStory([slides.cover, slides.source]), false, 'at least three');
  assert.equal(validStory([slides.cover, ...Array(9).fill(slides.number), slides.source]), false, 'at most ten');
  const catalogue = JSON.parse(readFileSync(new URL('public/social/photos.json', portal), 'utf8'));
  assert.deepEqual(photosFor(catalogue, 'bill:x', 'bill', 'senate')[0], 'senate-chamber');
  assert.deepEqual(photosFor(catalogue, 'grant:GA34203', 'grant'), ['qantas-founders-roof', 'qantas-founders-twilight']);
  assert.deepEqual(photosFor(catalogue, 'grant:GA1', 'grant'), [], 'grants have no default photograph');
  assert.equal(photoFor(catalogue, 'senate-chamber').credit, 'Photo: JJ Harrison, CC BY-SA 3.0, via Wikimedia Commons');
  assert.equal(photoFor({ ...catalogue, photos: { bad: { ...catalogue.photos['senate-chamber'], licence: 'All rights reserved' } } }, 'bad'), null, 'an unaccepted licence is never drawn');
  for (const p of Object.values(catalogue.photos)) assert.match(p.licence, /^(CC0|Public domain|CC BY(-SA)?( \d(\.\d)?)?( [A-Z]{2})?)$/, p.file);
});

test('the Worker serves /og/story/<date>/<n>.jpg from the stored edition, keyed on the slide text, and 404s otherwise', async () => {
  const renders = [];
  globalThis.__storyRenders = renders;
  const compiled = await build({ entryPoints: [new URL('src/index.ts', portal).pathname], bundle: true, platform: 'browser', format: 'esm', write: false, external: ['node:*'], plugins: [{ name: 'record-image-renderer', setup(b) {
    b.onResolve({ filter: /^\.\/og-render$/ }, () => ({ path: 'image-renderer', namespace: 'og-story-test' }));
    b.onLoad({ filter: /.*/, namespace: 'og-story-test' }, () => ({ contents: 'export async function renderOgPng(){return new Uint8Array([137,80,78,71])}; export async function renderOgJpeg(){return new Uint8Array([255,216,255,224])}; export async function renderStoryJpeg(slide,images,fonts,format){globalThis.__storyRenders.push({format,slide,images});return new Uint8Array([255,216,255,224,0,1])}', loader: 'js' }));
  } }] });
  const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('migrations/0005_social_publication.sql', portal), 'utf8')); sqlite.exec(readFileSync(new URL('migrations/0007_social_stories.sql', portal), 'utf8'));
  const post = { date: '2026-09-15', kind: 'bill', subject: 'bill:au-federal-r7513', title: 'Cash Distribution Framework Bill 2026', url: 'https://opax.com.au/bill/au-federal-r7513', text: 'x', slides: [slides.cover, slides.list, slides.source] };
  sqlite.prepare('INSERT INTO social_editions VALUES(?,?,?,?)').run(post.date, post.subject, JSON.stringify(post), '2026-09-14T22:00:00Z');
  const db = { prepare(sql) { let args = []; return { bind(...a) { args = a; return this; }, async first() { return sqlite.prepare(sql).get(...args) ?? null; }, async all() { return { results: sqlite.prepare(sql).all(...args) }; }, async run() { return { meta: { changes: 0 } }; } }; } };
  const store = new Map();
  globalThis.caches = { default: { async match(req) { return store.get(req.url); }, async put(req, res) { store.set(req.url, res); } } };
  const assets = [];
  const env = { CACHE_EPOCH: 'test-epoch', COMMUNITY_DB: db, GENERATION_CACHE: { async get() { return null; } }, ASSETS: { async fetch(req) { assets.push(new URL(req.url).pathname); if (req.url.endsWith('/social/photos.json')) return Response.json(JSON.parse(readFileSync(new URL('public/social/photos.json', portal), 'utf8'))); return new Response(new Uint8Array([1, 2, 3])); } } };
  const pending = [];
  const ctx = { waitUntil(p) { pending.push(p); } };
  const get = (url, method = 'GET') => worker.fetch(new Request(url, { method }), env, ctx);

  const one = await get('https://opax.com.au/og/story/2026-09-15/1.jpg');
  assert.equal(one.status, 200); assert.equal(one.headers.get('content-type'), 'image/jpeg');
  assert.equal(one.headers.get('x-opax-story'), '2026-09-15/1'); assert.equal(one.headers.get('x-opax-format'), 'portrait'); assert.equal(one.headers.get('x-opax-subject'), post.subject);
  assert.equal(one.headers.get('x-opax-cache'), 'MISS');
  assert.equal(renders.length, 1); assert.equal(renders[0].slide.type, 'cover');
  assert.ok(renders[0].images.photo.startsWith('data:image/jpeg;base64,'), 'the catalogue photograph is read from the asset store');
  assert.equal(renders[0].images.credit, 'Photo: JJ Harrison, CC BY-SA 3.0, via Wikimedia Commons');
  assert.ok(assets.includes('/social/photos/senate-chamber.jpg'));

  await Promise.all(pending);
  const head = await get('https://opax.com.au/og/story/2026-09-15/1.jpg', 'HEAD');
  assert.equal(head.status, 200); assert.equal(head.headers.get('x-opax-cache'), 'HIT'); assert.equal(head.headers.get('x-opax-story'), '2026-09-15/1');
  assert.equal(await head.text(), '', 'HEAD carries no body');
  assert.equal(renders.length, 1, 'a HIT does not draw again');
  const key = [...store.keys()][0];
  assert.match(key, new RegExp(`/story/test-epoch/\\d+/${STORY_VERSION}/feed/2026-09-15/1/[0-9a-f]{8}$`), key);
  assert.equal(renders[0].format, 'feed');
  const frame = await get('https://opax.com.au/og/story/2026-09-15/1.jpg?format=story');
  assert.equal(frame.status, 200); assert.equal(frame.headers.get('x-opax-format'), 'story', 'a story frame says so'); assert.equal(frame.headers.get('x-opax-story'), '2026-09-15/1');
  assert.equal(renders.at(-1).format, 'story', 'drawn at 9:16'); assert.equal(renders.length, 2, 'the frame is cached apart from the feed slide');

  const three = await get('https://opax.com.au/og/story/2026-09-15/3.jpg');
  assert.equal(three.status, 200); assert.equal(renders.at(-1).slide.type, 'source'); assert.equal(renders.at(-1).images.photo, null, 'a type slide reads no photograph');
  for (const bad of ['https://opax.com.au/og/story/2026-09-15/4.jpg', 'https://opax.com.au/og/story/2026-09-15/0.jpg', 'https://opax.com.au/og/story/2026-09-15/11.jpg', 'https://opax.com.au/og/story/2026-02-30/1.jpg', 'https://opax.com.au/og/story/2026-09-15/1.png']) {
    const res = await get(bad);
    assert.ok(res.status === 404 || res.status === 503, `${bad}: ${res.status}`);
    assert.notEqual(res.headers.get('content-type'), 'image/jpeg', bad);
  }
});

test('a story frame is the same slide drawn at 1080x1920 with Instagram\'s bands left clear', async () => {
  const tree = storySlideTree(slides.cover, { photo, credit }, 'story');
  assert.equal(tree.props.style.height, 1920); assert.equal(tree.props.style.paddingTop, 250); assert.equal(tree.props.style.paddingBottom, 250);
  const band = images(tree).find(n => n.props.width === 1080);
  assert.equal(band.props.height, 1210, 'the photograph runs out under the top band');
  const draw = async (slide, format) => {
    const size = format === 'story' ? { width: 1080, height: 1920 } : { width: 1080, height: 1350 };
    const svg = await satori(storySlideTree(slide, {}, format), { ...size, fonts });
    const r = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } });
    const rendered = r.render();
    try { return new Uint8Array(encode({ data: rendered.pixels, width: rendered.width, height: rendered.height }, 90).data); } finally { rendered.free(); r.free(); }
  };
  const frame = decode(await draw(slides.number, 'story'), { useTArray: true, tolerantDecoding: true, maxMemoryUsageInMB: 512 });
  assert.deepEqual([frame.width, frame.height], [1080, 1920]);
  const feed = decode(await draw(slides.number, 'feed'), { useTArray: true, tolerantDecoding: true, maxMemoryUsageInMB: 512 });
  assert.deepEqual([feed.width, feed.height], [1080, 1350], 'the feed is unchanged');
});

test('all nine electoral slide templates draw the exact line without clipping in feed and story formats', async () => {
  const line = 'Authorised by Jake Tracey, Noice Pty Ltd, Level 6, 608/343 Little Collins Street, Melbourne VIC 3000.';
  for (const format of ['feed', 'story']) for (const [name, slide] of Object.entries(slides)) {
    const tree = storySlideTree({...slide, authorisation: line}, {}, format);
    const authorisation = walk(tree).find(n => n.props?.children === line);
    assert.ok(authorisation, `${name} (${format})`);
    assert.equal(authorisation.props.style.textOverflow, undefined);
    assert.equal(authorisation.props.style.overflow, undefined);
    // Exercise real font layout for each template; no missing glyph/overflow fallback.
    const svg = await satori(tree, {...(format === 'story' ? {width:1080,height:1920} : {width:1080,height:1350}), fonts, embedFont: false});
    const rendered = [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map(m => ({attrs: m[1], text: m[2]}));
    const start = rendered.findIndex(n => n.text.startsWith('Authorised'));
    assert.ok(start >= 0, `${name} (${format}): visible authorisation`);
    const author = rendered.slice(start).filter(n => /font-size="22"/.test(n.attrs));
    assert.equal(author.map(n => n.text).join(''), line, `${name} (${format}): full rendered line`);
    const maximum = format === 'story' ? 1670 : 1350;
    for (const part of author) {
      const y = Number(/\by="([^"]+)"/.exec(part.attrs)?.[1]);
      assert.ok(Number.isFinite(y) && y <= maximum, `${name} (${format}): inside the image and story safe area`);
    }
  }
});

test('navy, paper and full-bleed editions render a verbatim quotation at both sizes', async()=>{
  const quotation = '“A complete quotation stays together, including punctuation and the last word.”';
  for (const theme of ['paper','navy','photo']) for (const format of ['feed','story']) {
    const height = format==='story' ? 1920 : 1350;
    const tree = storySlideTree({...slides.coverInset, theme, quotation, dateline:'26 Nov 2026 · Proof'}, {photo, credit, inset},format);
    assert.ok(texts(tree).includes(quotation));
    assert.ok(texts(tree).includes('26 Nov 2026 · Proof'));
    assert.equal(tree.props.style.background,theme==='paper'?'#FFFFFF':'#142A43');
    const img = images(tree).find(i=>i.props.src===photo);
    assert.equal(img.props.height===height,theme==='photo');
    assert.equal(walk(tree).find(el=>el.props?.children===quotation).props.style.fontFamily,'Public Sans');
    const svg = await satori(tree, {width:1080,height,fonts});
    assert.ok(svg.includes('width="1080"'));
  }
});
