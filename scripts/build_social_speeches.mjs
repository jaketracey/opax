// Default and --check validate the shipped sample offline. Only --refresh makes requests.
// Search discovers leads. Verify each one against the underlying OPAX record before use.
// Only independently reviewed, verbatim passages may appear on a quote slide.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = new URL('../portal/public/', import.meta.url);
const output = new URL('social/speeches.json', root);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const origin = 'https://opax.com.au';
const topics = ['housing supply', 'public housing', 'renewable energy', 'negative gearing', 'interest rates', 'aged care'];
const basis = 'Selected federal Hansard speeches containing the same phrase in the same chamber. Mentions count case-insensitive exact matches. Words are whitespace-separated in OPAX text. Dates are sitting days. Parliament links cover the day. A shared phrase alone tells us nothing about a change of view.';
const day = 86400000;
const daysBefore = (date, days) => new Date(Date.parse(date) - days * day).toISOString().slice(0, 10);
const validDate = date => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && daysBefore(date, 0) === date;
const windows = asOf => ({
  recent: { since: daysBefore(asOf, 41), until: asOf },
  earlier: { since: daysBefore(asOf, 4 * 366), until: daysBefore(asOf, 41 + 366) },
});
const inRange = (date, {since, until}) => validDate(date) && date >= since && date <= until;

// Restrict the comparison to debate sections. Generic headings like "Bills" add little context.
const headings = new Map([
  ['BILLS', null], ['ADJOURNMENT', null],
  ['STATEMENTS BY MEMBERS', 'Statements by members'], ['STATEMENTS BY SENATORS', 'Statements by senators'],
  ['MINISTERIAL STATEMENTS', 'Ministerial statements'], ['MATTERS OF URGENCY', 'Matters of urgency'],
  ['MATTERS OF PUBLIC IMPORTANCE', 'Matters of public importance'],
  ['QUESTIONS WITHOUT NOTICE', 'Questions without notice'],
  ['QUESTIONS WITHOUT NOTICE: TAKE NOTE OF ANSWERS', 'Take note of answers'],
]);
const heading = row => {
  const [name, section, date, extra] = row.title?.split(' — ') ?? [];
  if (extra === undefined && name === row.speaker && date === row.date) return headings.get(section?.toUpperCase());
};

// Require the URL recorded by the source for the right chamber AND date. Upgrade legacy HTTP.
function sourceLink(raw, chamber, date) {
  if (!['senate', 'representatives'].includes(chamber) || !validDate(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const house = chamber === 'senate' ? 'hansards' : 'hansardr';
  const url = 'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;adv=yes;orderBy=_fragment_number,doc_date-rev;page=0;query=Dataset%3A'
    + house + ',' + house + '80%20Date%3A' + d + '%2F' + m + '%2F' + y + ';rec=0;resCount=Default';
  return typeof raw === 'string' && raw.replace(/^http:/, 'https:') === url ? url : null;
}

function isMember(row, people) {
  const found = people.filter(p => p.pid === row.person_id || p.name === row.speaker);
  return found.length === 1 && /^\d+$/.test(row.person_id) && found[0].pid === row.person_id &&
    found[0].name === row.speaker && found[0].first <= Number(row.date.slice(0, 4)) &&
    found[0].representation?.some(r => r.jurisdiction === 'federal' && r.chamber === row.chamber);
}

const mentions = (text, topic) => typeof text === 'string' ? (text.match(new RegExp('\\b' + topic + '\\b', 'gi')) ?? []).length : 0;

// Only short, reviewed extracts. A match in a debate can be a member reading someone
// else's letter. The editor checks the speaker's paragraph in the original chamber XML.
// Refresh must independently match the named contribution and its exact unaltered words.
const reviewed = read(new URL('social_quotes.json', import.meta.url));
export function excerpt(row, gid, text) {
  const approved = reviewed[row.slug];
  if (!approved) return null;
  const {quote, speaker, proof} = approved;
  const kind = row.chamber === 'senate' ? 'lords' : 'debate';
  if (speaker !== row.speaker || gid !== approved.gid || !gid.startsWith('uk.org.publicwhip/' + kind + '/' + row.date + '.') ||
      typeof proof !== 'boolean' || typeof quote !== 'string' || !/^[A-Z][^\n…]{15,199}[.?!]$/.test(quote) ||
      quote.split(/\s+/).length > 25 || !text.includes(quote))
    throw new Error('Reviewed quotation no longer matches ' + row.slug);
  return {quote, gid, proof};
}

function eligible(row, topic, range, people) {
  return row?.kind === 'speech' && row.state === 'federal' && row.speaker_type === 'member' &&
    !row.speaker_attribution && !row.participants && row.speaker && /^speech-[1-9]\d*$/.test(row.slug) &&
    Number.isInteger(row.word_count) && row.word_count >= 200 && inRange(row.date, range) &&
    sourceLink(row.source_url, row.chamber, row.date) && heading(row) !== undefined &&
    mentions(row.snippet, topic) && isMember(row, people);
}

function verify(row, topic, record) {
  const {labels, metadata: m, text} = record;
  const hits = mentions(text, topic);
  const words = hits ? text.trim().split(/\s+/).length : 0;
  if (record.slug !== row.slug || record.speaker !== row.speaker || record.title !== row.title ||
      record.speaker_attribution || record.participants || labels?.speaker_type !== 'member' ||
      labels.kind !== 'speech' || labels.state !== 'federal' || labels.chamber !== row.chamber ||
      m?.person_id !== row.person_id || m.speaker_raw !== row.speaker || m.date !== row.date ||
      'speech-' + m.speech_id !== row.slug || m.talktype !== 'speech' || m.word_count !== row.word_count ||
      words < 200 ||
      /^(?:I (?:move|present|table)|by leave|the question is|on a point of order)\b/i.test(text.trim())) return null;
  const sourceUrl = sourceLink(m.source_url, row.chamber, row.date);
  if (!sourceUrl) return null;
  return {date: row.date, slug: row.slug, title: heading(row), words, mentions: hits, excerpt: excerpt(row, m.gid, text), url: origin + '/doc/' + row.slug, sourceUrl};
}

export async function buildSpeeches(asOf, people, get) {
  if (!validDate(asOf)) throw new Error('Missing federal Hansard coverage date');
  const periods = windows(asOf);
  const speeches = [];
  const records = new Map();
  async function example(row, topic) {
    if (!records.has(row.slug)) records.set(row.slug, await get('/api/resource/' + row.slug));
    return verify(row, topic, records.get(row.slug));
  }
  async function search(topic, range, per) {
    const params = new URLSearchParams({q: topic, kind: 'speech', state: 'federal', venue: 'chamber',
      sort: 'newest', mode: 'keyword', per, ...range});
    const {results, query, kind} = await get('/api/search?' + params);
    if (query !== topic || kind !== 'speech' || !Array.isArray(results)) throw new Error('Unexpected search result');
    return results.filter(row => eligible(row, topic, range, people))
      .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  }
  for (const topic of topics) {
    const recent = await search(topic, periods.recent, '70');
    if (!recent.length) continue;
    const earlier = await search(topic, periods.earlier, '200');
    let added = 0, attempts = 0;
    for (const row of recent) {
      if (added >= 2 || attempts >= 4) break;
      if (speeches.some(s => s.speaker === row.speaker)) continue;
      const prior = earlier.find(r => r.speaker === row.speaker && r.person_id === row.person_id && r.chamber === row.chamber && r.slug !== row.slug);
      if (!prior) continue;
      attempts++;
      const now = await example(row, topic);
      if (!now) continue;
      const then = await example(prior, topic);
      if (!then) continue;
      speeches.push({speaker: row.speaker, personId: row.person_id, topic, chamber: row.chamber, recent: now, earlier: then});
      added++;
    }
  }
  return {asOf, basis, speeches};
}

export function checkSpeeches(data, people, coverage) {
  const {asOf, speeches} = data;
  if (!validDate(coverage) || !validDate(asOf) || asOf > coverage || data.basis !== basis ||
      !Array.isArray(speeches) || speeches.length < 3) throw new Error('Incomplete speech sample');
  const used = new Set();
  const periods = windows(asOf);
  for (const s of speeches) {
    if (used.has(s.speaker) || !topics.includes(s.topic)) throw new Error('Invalid speaker or topic');
    used.add(s.speaker);
    for (const when of ['recent', 'earlier']) {
      const record = s[when];
      if (!inRange(record.date, periods[when]) || !isMember({...s, person_id: s.personId, date: record.date}, people) ||
          !/^speech-[1-9]\d*$/.test(record.slug) || used.has(record.slug) || record.url !== origin + '/doc/' + record.slug ||
          !record.sourceUrl || sourceLink(record.sourceUrl, s.chamber, record.date) !== record.sourceUrl ||
          !Number.isSafeInteger(record.words) || record.words < 200 || !Number.isSafeInteger(record.mentions) ||
          record.mentions < 1 || record.mentions * 2 > record.words || ![...headings.values()].includes(record.title) ||
          JSON.stringify(record.excerpt) !== JSON.stringify(excerpt({...s, slug:record.slug, date:record.date},
            record.excerpt?.gid, reviewed[record.slug]?.quote ?? '')) ||
          Object.keys(record).sort().join() !== 'date,excerpt,mentions,slug,sourceUrl,title,url,words')
        throw new Error('Invalid speech reference for ' + s.speaker);
      used.add(record.slug);
    }
  }
}

async function request(path) {
  await delay(400);
  const response = await fetch(origin + path, {headers: {accept: 'application/json',
    'user-agent': 'OPAXBot/1.0 (+https://opax.com.au/about; corrections@opax.com.au)'},
    signal: AbortSignal.timeout(30000), redirect: 'error'});
  if (!response.ok) throw new Error('OPAX returned ' + response.status + ' for ' + path);
  return response.json();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--check';
  const ifNewer = mode === '--refresh' && process.argv[3] === '--if-newer';
  if (!['--check', '--refresh'].includes(mode) || process.argv.length > (ifNewer ? 4 : 3))
    throw new Error('Usage: node scripts/build_social_speeches.mjs [--check|--refresh [--if-newer]]');
  const coverage = read(new URL('corpus.json', root)).refresh.latest_source_dates.openaustralia;
  const {people} = read(new URL('parliamentarians.json', root));
  const previous = ifNewer && existsSync(output) ? read(output) : null;
  const refresh = mode === '--refresh' && (!previous || previous.asOf < coverage);
  const data = refresh ? await buildSpeeches(coverage, people, request) : previous ?? read(output);
  checkSpeeches(data, people, coverage);
  if (refresh) writeFileSync(output, JSON.stringify(data) + '\n');
  const ready = data.speeches.filter(p => p.recent.excerpt && p.earlier.excerpt).length;
  console.log(data.speeches.length + ' federal Hansard matches through ' + data.asOf + ', ' + ready + ' reviewed quote pairs');
}
