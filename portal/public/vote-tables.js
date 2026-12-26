// Division and voting-record rollout using the shared server-mode core.
import {dataTableHTML, mountDataTable, applyQuery, guardTableURL} from './datatable.js?v=82d7ff60e0';
// Guard and render must share the core module's rejection-state registry.
export {guardTableURL};
import {shortDate} from './format.js';
import {statusLabelHTML} from './labels.js?v=3d4c26573f';
import {divisionPlain} from './division-markdown.js?v=9914870fea';

const sentence = value => { const text = String(value || '').replace(/_/g, ' ').trim(); return text ? text[0].toUpperCase() + text.slice(1).toLowerCase() : ''; };
const count = value => value == null || value === '' ? null : Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const safeLink = value => typeof value === 'string' && /^(?:\/(?!\/)|https?:\/\/)/i.test(value) ? value : null;
/* The Hansard heading's own prefix, in capitals: "BILLS - Treasury Laws
   Amendment ...". Under BILLS the rest is the record's name; the other
   headings keep their word, in sentence case ("Business - Rearrangement",
   "Matters of urgency - Taxation"), as the older rows already read. Older rows write "Bills - " in title case. Only these headings:
   a title that opens with an acronym keeps it. */
const HEADINGS = /^(BILLS|Bills|BUSINESS|DOCUMENTS|MATTERS OF URGENCY|MATTERS OF PUBLIC IMPORTANCE|COMMITTEES|MOTIONS|NOTICES|PETITIONS|STATEMENTS|REGULATIONS AND DETERMINATIONS)\s+[-–—]\s+(\S.*)$/;
export function headingTitle(value) {
  const text = divisionPlain(value), heading = HEADINGS.exec(text);
  if (!heading) return text;
  return /^(?:BILLS|Bills)$/.test(heading[1]) ? heading[2] : `${sentence(heading[1])} - ${heading[2]}`;
}
const divisionLink = value => /^[a-z0-9][a-z0-9-]*$/.test(String(value || '')) ? `/doc/${String(value).startsWith('division-') ? value : `division-${value}`}` : null;

/** Classify the recorded title, never the stage, tally or a speech in the question text.
 * Limitation of debate can also be the stage of a content amendment or final passage.
 * Only explicit motions about running the debate belong in the procedural group. */
export function isProceduralDivision(title) {
  const text = divisionPlain(title).toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  return /\b(?:suspend(?:ing)?|suspension of) (?:the |so much of the )?(?:standing(?: and sessional)?|sessional) orders?\b/.test(text)
    || /\bsuspend (?:the )?(?:usual )?(?:procedural |procedual )?(?:rules|orders)(?=\s*(?:$|[\[(])|\s+(?:to|so|for a motion)\b)/.test(text)
    || /(?:^|\s)(?:that the question be (?:now )?put|put the question|speed things along)(?=\s*(?:$|[\[(]))/.test(text)
    || /(?:^|\s)put the motion$/.test(text)
    || /(?:^|\s)(?:closure of (?:the )?debate|allotment of time)\b/.test(text)
    || /(?:^|[-;:]\s+)end debate\b/.test(text)
    || /(?:^|[-;:]\s+)don't let (?:a )?vote happen(?=\s*(?:$|[\[(]))/.test(text)
    || /(?:^|[-;:]\s+)(?:closure|guillotine)\s*(?:$|[-;:(])/.test(text)
    || /\b(?:member|senator) be no (?:longer|further) heard\b/.test(text)
    || /(?:^|[-;:]\s+)(?:(?:do not|don't) )?(?:stop|stopping)\b[^.;:]*\b(?:speaking|speeaking|spearking|talking)\b/.test(text)
    || /\b(?:member|mp|senator)\b[^.;:]*\sstop speaking\b/.test(text)
    || /\bstop debating (?:the )?bill until\b/.test(text)
    || /\b(?:adjourn(?:ment of)? (?:the )?debate|debate be (?:now )?adjourned)\b/.test(text)
    || /(?:^|[-;:])\s*(?:leave (?:be granted|to (?:introduce|move|proceed|withdraw))|(?:grant|refuse) leave|order of business|rearrangement of (?:the )?business|business - rearrangement)\b/.test(text);
}
export const PROCEDURAL_TITLES_PATH = '/procedural-division-titles.json';
export const PROCEDURAL_VOTES_NOTE = 'Votes on how the debate ran, such as closing debate or suspending standing orders. They are not votes on the bill itself.';
export const proceduralTagHTML = () => '<span class="ui-tag procedural-tag">Procedural</span>';

/** Older bill exports omit titles. The release lookup keeps only explicit procedural
 * titles, read from the published division files. A missing title stays substantive. */
const divisionGroups = rows => ({substantive: rows.filter(row => !row.procedural), procedural: rows.filter(row => row.procedural)});
export function billDivisionGroups(divisions = [], titles = {}) {
  return divisionGroups(divisionRows(divisions, true, titles));
}
export function billVoteSummary(groups) {
  const n = groups.substantive.length, p = groups.procedural.length;
  return `${n} substantive vote${n === 1 ? '' : 's'}${p ? `; ${p} procedural vote${p === 1 ? '' : 's'}` : ''}`;
}

export const divisionColumns = [
  {key:'title', label:'Title', type:'text', primary:true},
  {key:'date', label:'Date', type:'date'},
  {key:'chamber', label:'Chamber', type:'category', facet:'chips'},
  {key:'outcome', label:'Outcome', type:'category', facet:'chips', hideWhenConstant:false},
  {key:'ayes', label:'Ayes', type:'count', format:'exact', bar:true, facet:'range'},
  {key:'noes', label:'Noes', type:'count', format:'exact', bar:true, facet:'range'},
];
export const voteColumns = [
  {key:'title', label:'Bill or division', type:'text', primary:true},
  {key:'date', label:'Date', type:'date'},
  {key:'vote', label:'Vote', type:'category', facet:'chips'},
  {key:'party_position', label:'Party position', type:'category', facet:'chips'},
];

// Several divisions can share a day, stage, tally and even the same question.
// The OpenAustralia key ends in the source's divnumber. Older record IDs do
// not, so use only a numbered division URL for those.
function sittingDivisionCaption(row, href) {
  // The server's first page carries only the short caption. Later pages
  // come from the table API with the source fields instead.
  if (row.sittingCaption != null) return row.sittingCaption;
  const number = /^\/doc\/division-federal-(?:representatives|senate)-oa-\d{4}-\d{2}-\d{2}-(\d+)$/.exec(href)?.[1]
    || /\/divisions\/(?:representatives|senate)\/\d{4}-\d{2}-\d{2}\/(\d+)\b/.exec(row.url || row.source_url || '')?.[1];
  const heading = headingTitle(row.name);
  const title = String(row.title || '').replace(/, \d{1,2} [A-Z][a-z]{2} \d{4}$/, '');
  // A stage-only title loses the bill's name on a page covering many bills.
  const bill = /^(BILLS|Bills)\s+[-–—]/.test(row.name || '') && heading !== title
    ? heading.split(';')[0].trim() : '';
  const text = [number && `Division ${number}`, bill, divisionPlain(row.question)].filter(Boolean).join(' · ');
  return text.length > 140 ? text.slice(0,140).replace(/\s+\S*$/, '') + '…' : text;
}

export function divisionTableConfig(params = {}, caption = 'Divisions', pageType = 'bill') {
  const scope = {};
  if (params.bill) scope['f.bill'] = JSON.stringify([params.bill]);
  if (params.jurisdiction) scope['f.jurisdiction'] = JSON.stringify([params.jurisdiction]);
  if (params.start) scope['f.sitting'] = JSON.stringify([params.start]);
  return {id:'division-table', caption, columns:divisionColumns, source:{endpoint:'/api/table/divisions', params:scope},
    pageSize:25, defaultSort:{key:'date', dir:'desc'}, primaryLink:row => safeLink(row.href),
    ...(pageType === 'sitting' ? {primaryLinkCaption:sittingDivisionCaption} : {}),
    phone:{figure:['outcome', {key:'ayes', to:'noes'}], meta:['chamber']},
    export:{filename:'divisions.csv'}, urlKey:'dv', pageType};
}
/**
 * What a profile's vote table holds against the whole count above it: "The 10 most recent of 2,938
 * recorded divisions." Recorded votes are divisions; without them the rows are the latest votes on
 * bills, a different unit, so the line says which.
 */
export function voteScopeLine(shown, total, recorded = true) {
  const n = Number(shown) || 0, m = Number(total) || 0;
  if (!n) return '';
  const fmt = value => value.toLocaleString('en-AU');
  if (!recorded) return `The ${n === 1 ? 'latest vote' : `${fmt(n)} latest votes`} on bills${m ? `, from ${fmt(m)} recorded division${m === 1 ? '' : 's'}` : ''}.`;
  if (m <= n) return `All ${fmt(n)} recorded division${n === 1 ? '' : 's'}.`;
  return `The ${n === 1 ? 'most recent' : `${fmt(n)} most recent`} of ${fmt(m)} recorded divisions.`;
}
export function voteTableConfig(person, caption = 'Voting record') {
  const people = [...new Set((Array.isArray(person) ? person : [person]).filter(Boolean))];
  return {id:'vote-table', caption, columns:voteColumns, source:{endpoint:'/api/table/votes', params:{'f.person':JSON.stringify(people)}},
    pageSize:25, defaultSort:{key:'date', dir:'desc'}, primaryLink:row => safeLink(row.href),
    // Whether the member voted with their party, where the record says.
    phone:{figure:['vote'], meta:['date', {key:'party_position', omit:['Not recorded']}]},
    export:{filename:'voting-record.csv'}, urlKey:'vr', pageType:'person'};
}

const nameKey = name => String(name || '').normalize('NFKC').replace(/[‘’ʼ`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
// The index keeps some names with the apostrophe the record prints ("danny o’brien").
const namedKeys = (name, votes) => votes?._names?.[nameKey(name)] || votes?._names?.[String(name || '').trim().toLowerCase()] || [];
const keyParliament = key => /^([a-z]+):/.exec(String(key))?.[1] || 'federal';
/** The vote records of a person: their own id's and those under their name. `states` is given for a person known
 *  only from a seat roster, who has no verified vote id: then only their own parliament's records are theirs
 *  (Steve Martin, Benambra, is not the senator of that name, 2018 to 2019).
 * @returns {string[]} */
export function personVoteKeys(name, personId, votes = {}, states = null) {
  const named = namedKeys(name, votes);
  return [...new Set([personId, ...(states ? named.filter(key => states.includes(keyParliament(key))) : named)].filter(Boolean))];
}
const PARLIAMENT_NAMES = {federal:'federal', nsw:'New South Wales', vic:'Victorian', qld:'Queensland', sa:'South Australian', wa:'Western Australian', tas:'Tasmanian', act:'ACT', nt:'Northern Territory'};
/** What that page says of another person's votes under the same name; '' when there are none. */
export function namesakeVotesLine(name, votes = {}, states = null) {
  const others = states ? [...new Set(namedKeys(name, votes).map(keyParliament).filter(id => !states.includes(id)))] : [];
  return others.length ? `Another ${name} voted in the ${others.map(id => PARLIAMENT_NAMES[id] || id).join(' and ')} parliament${others.length > 1 ? 's' : ''}. Those votes are not shown here.` : '';
}

/**
 * The one rule for a profile's vote rows, shared by SSR, the client and the votes table that
 * hydration and CSV export read: per key, its recorded votes when the recorded-vote export
 * publishes them under the same identity as votes.json, otherwise that key's bill votes.
 * @returns {{rows: object[], recorded: boolean}}
 */
export function personVoteRecords(keys = [], votes = {}, recentData = null) {
  const published = recentData?._meta?.schema === 1 && recentData._meta.source === 'opax-parli-db' && recentData._meta.coverage === 'recorded';
  let recorded = false;
  const rows = keys.flatMap(key => {
    const record = votes?.[key];
    if (!record || typeof record.name !== 'string') return [];
    const recent = published ? recentData.people?.[key] : null;
    if (recent && nameKey(recent.name) === nameKey(record.name) && Array.isArray(recent.recent) && recent.recent.length) {
      recorded = true;
      return recent.recent;
    }
    return [...(record.for || []).map(row => ({...row, vote:isProceduralDivision(row.title || row.name) ? 'aye' : 'For the bill'})), ...(record.against || []).map(row => ({...row, vote:isProceduralDivision(row.title || row.name) ? 'no' : 'Against the bill'}))];
  });
  return {rows, recorded};
}

const chambers = {senate:'Senate', representatives:'House of Representatives', nsw_la:'New South Wales Legislative Assembly',
  nsw_lc:'New South Wales Legislative Council', vic_la:'Victorian Legislative Assembly', vic_lc:'Victorian Legislative Council', qld_la:'Queensland Legislative Assembly'};
/**
 * A division's identity: its chamber, sitting day and division number, read from the division's own
 * address ("…/divisions/senate/2026-08-19/6"), else the record's slug or key. Never its tally, stage or
 * question. '' when the record carries none, so the row is kept as its own.
 */
export function divisionIdentity(division) {
  const url = String(division?.url || division?.source_url || '');
  const numbered = /\/divisions\/([a-z_]+)\/(\d{4}-\d{2}-\d{2})\/(\d+)\b/.exec(url);
  if (numbered) return `${numbered[1]}|${numbered[2]}|${Number(numbered[3])}`;
  const own = String(division?.slug || division?.key || '').replace(/^division-/, '');
  return own ? `key:${own}` : '';
}
export function divisionRows(divisions = [], deduplicate = false, titles = {}, pageType = 'bill') {
  const unique = new Map();
  for (const division of divisions) {
    const heading = division.title || (pageType === 'sitting' ? division.name : '');
    const stage = (division.stage ? sentence(division.stage) : headingTitle(heading)) || 'Division';
    const date = String(division.date || '');
    // Keep the existing bill-list rule: repeated register counts are one row.
    // Repeated records of one division are one row; two divisions are never one row because their
    // tallies, stage or question match (two amendments can both go 11 to 24 on one day).
    const key = deduplicate ? divisionIdentity(division) || `row:${unique.size}` : division.slug || division.key || unique.size;
    if (unique.has(key)) continue;
    const outcome = ({affirmative:'Agreed', negative:'Not agreed'}[division.outcome || division.result]) || sentence(division.outcome || division.result) || 'Not recorded';
    const row = {title:[stage, date ? shortDate(date) : ''].filter(Boolean).join(', '), date, kind:divisionKind(division),
      chamber:chambers[division.house] || sentence(division.house) || 'Not recorded', outcome,
      // The lookup identifies explicit procedure without changing the exported stage/heading kinds.
      ayes:count(division.ayes), noes:count(division.noes), procedural:isProceduralDivision(division.title || division.name || titles[division.key]),
      href:divisionLink(division.slug || division.key) || safeLink(division.source_url || division.url)};
    if (pageType === 'sitting') row.sittingCaption = sittingDivisionCaption({...division,title:row.title},row.href);
    unique.set(key, row);
  }
  return [...unique.values()];
}

/* What a division was, read from the record's own stage or heading, never from the question's words
   (a question opens with whoever was speaking, and a speech can mention anything). "limitation": a
   question the record files under limitation of debate, put under a time limit on the debate; it can be
   an amendment or a reading. "procedure": the house's own business (business motions, rearrangement,
   suspending standing orders, declaring a bill urgent, closure, adjournment). Everything else is "bill". */
const LIMITATION = /^limitation of debate$/i;
const PROCEDURE = /^(?:business(?: motions?)?(?: - .*)?|rearrangement(?: of business)?|suspension of (?:standing|sessional|standing and sessional) orders|declaration of urgency|closure(?: of debate)?|adjournment|motion to adjourn)$/i;
export function divisionKind(division) {
  const labels = [String(division?.stage || '').replace(/_/g, ' ').trim(), headingTitle(division?.title || division?.name || '')]
    .flatMap(label => [label, label.split(/;\s*/).at(-1)]).filter(Boolean);
  if (labels.some(label => LIMITATION.test(label))) return 'limitation';
  if (labels.some(label => PROCEDURE.test(label))) return 'procedure';
  return 'bill';
}

const DIVISION_GROUPS = {
  limitation: {id:'division-limitation-table', urlKey:'dl', caption:'Votes under limitation of debate',
    summary:n => `${n} ${n === 1 ? 'vote' : 'votes'} under limitation of debate`,
    phrase:'on this bill under a limitation of debate, a time limit set on the debate'},
  procedure: {id:'division-procedure-table', urlKey:'dp', caption:'Votes on procedure',
    summary:n => `${n} ${n === 1 ? 'vote' : 'votes'} on procedure`,
    phrase:'on procedure for this bill, such as business motions or suspending standing orders'},
};
const theChamber = chamber => !chamber || chamber === 'Not recorded' ? 'parliament' : `the ${chamber}`;
const plural = (n, one, many) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`;

/**
 * One sentence per chamber for a recorded stage, in source order. Its count covers that stage's
 * folded table plus any rows explicitly identified as being listed under Procedural votes.
 * "On 19 Aug 2026 the Senate voted 11 times on this bill under a limitation of debate,
 * a time limit set on the debate: 5 agreed, 6 not agreed."
 */
export function divisionGroupSentences(rows = [], kind = 'limitation') {
  const group = DIVISION_GROUPS[kind];
  if (!group) return [];
  const byChamber = new Map();
  for (const row of rows) if (row.kind === kind) {
    if (!byChamber.has(row.chamber)) byChamber.set(row.chamber, []);
    byChamber.get(row.chamber).push(row);
  }
  return [...byChamber].map(([chamber, list]) => {
    const dates = [...new Set(list.map(row => row.date).filter(Boolean))].sort();
    const when = !dates.length ? '' : dates.length === 1 ? `On ${shortDate(dates[0])} ` : `Between ${shortDate(dates[0])} and ${shortDate(dates.at(-1))} `;
    const who = theChamber(chamber);
    const head = `${when}${when ? who : who[0].toUpperCase() + who.slice(1)} voted ${list.length === 1 ? 'once' : `${list.length.toLocaleString('en-AU')} times`} ${group.phrase}`;
    const agreed = list.filter(row => row.outcome === 'Agreed').length, not = list.filter(row => row.outcome === 'Not agreed').length;
    const other = list.length - agreed - not;
    const moved = list.filter(row => row.procedural).length;
    const location = moved ? (list.length === 1 ? ' It is listed under Procedural votes.'
      : ` ${plural(moved, 'of these is listed', 'of these are listed')} under Procedural votes.`) : '';
    if (list.length === 1) return `${head}, and the question was ${agreed ? 'agreed' : not ? 'not agreed' : 'given no recorded outcome'}.${location}`;
    return `${head}: ${[`${agreed.toLocaleString('en-AU')} agreed`, `${not.toLocaleString('en-AU')} not agreed`, other ? `${plural(other, 'with no recorded outcome', 'with no recorded outcome')}` : ''].filter(Boolean).join(', ')}.${location}`;
  });
}

const escText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
/** A table of rows already in hand: the same columns and phone layout, read and exported in the page. */
function localDivisionConfig(base, rows, overrides) {
  const {source: _source, ...rest} = base;
  return {...rest, ...overrides, rows};
}

/**
 * One bill renderer for SSR and the browser. Stage-based sentences count every recorded row,
 * including explicit procedural motions, and say how many are in the separate Procedural votes group.
 * Substantive limitation/procedure stages retain their folded tables. Explicit procedural titles
 * have their own closed group. Every table queries and exports its complete bounded bill rows.
 * The main substantive table always has the caption "Divisions on the bill".
 */
export function billDivisionTablesHTML(divisions = [], titles = {}, query = {}, suffix = '', proceduralQuery = {}, headingLevel = 2) {
  const rows = divisionRows(divisions, true, titles);
  const groups = divisionGroups(rows);
  const base = divisionTableConfig({}, 'Divisions on the bill', 'bill');
  const main = groups.substantive.filter(row => !DIVISION_GROUPS[row.kind]);
  const folded = Object.keys(DIVISION_GROUPS).map(kind => ({kind, rows:groups.substantive.filter(row => row.kind === kind)})).filter(g => g.rows.length);
  const sentences = Object.keys(DIVISION_GROUPS).flatMap(kind => divisionGroupSentences(rows, kind));
  const story = sentences.length ? `<p class="division-story">${sentences.map(escText).join(' ')}</p>` : '';
  const table = (list, overrides = {}, tableQuery = {}) => {
    const config = localDivisionConfig(base, list, {id:base.id + suffix, ...overrides});
    return voteTableHTML(config, voteTablePage(list, config, tableQuery));
  };
  const heading = headingLevel === 3 ? 'h3' : 'h2';
  const mainHTML = main.length ? table(main, {}, query) : groups.substantive.length ? ''
    : `<${heading}>Divisions</${heading}><p>No substantive divisions recorded.</p>`;
  const foldedHTML = folded.map(({kind, rows: list}) => {
    const group = DIVISION_GROUPS[kind];
    const html = table(list, {id:group.id + suffix, urlKey:group.urlKey, caption:group.caption,
      export:{filename:`divisions-${kind}.csv`}});
    // With no main substantive rows, retain the reviewed open stage groups.
    return `<details class="ui-disclosure division-group" data-kind="${kind}"${main.length ? '' : ' open'}><summary>${escText(group.summary(list.length))}</summary><div class="ui-disclosure-body">${html}</div></details>`;
  }).join('');
  const proceduralHTML = groups.procedural.length
    ? `<details class="ui-disclosure procedural-votes"><summary>Procedural votes (${groups.procedural.length})</summary><div class="ui-disclosure-body"><p>${PROCEDURAL_VOTES_NOTE}</p>${table(groups.procedural, {id:base.id + '-procedural' + suffix, urlKey:'pv', caption:'Procedural votes', export:{filename:'procedural-votes.csv'}}, proceduralQuery)}</div></details>` : '';
  return story + `<p class="bill-vote-summary">${billVoteSummary(groups)}.</p>` + mainHTML + foldedHTML + proceduralHTML;
}

const billIndexes = new WeakMap();
const titleKey = value => String(value || '').replace(/\s+/g,' ').trim().toLowerCase();
export function votingRows(votes = [], bills = []) {
  let index = billIndexes.get(bills);
  if (!index) {
    index = new Map();
    for (const bill of bills) for (const title of new Set([bill.title,...(bill.aliases || [])])) {
      if (!title) continue;
      const key = titleKey(title);
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push(bill);
    }
    billIndexes.set(bills,index);
  }
  return votes.map(v => {
    const title = headingTitle(v.title || v.name || 'Division');
    const matches = (index.get(titleKey(v.title || v.name)) || []).filter(b=>!v.jur || b.jurisdiction===v.jur);
    const billKey = v.bill_key || (matches.length===1 ? matches[0].key : '');
    const procedural = isProceduralDivision(v.title || v.name);
    const vote = procedural ? ({'For the bill':'aye', 'Against the bill':'no'}[v.vote] || v.vote) : v.vote;
    return {title, date:String(v.date || ''), procedural,
    vote:({aye:'Aye', no:'No', paired:'Paired', absent:'Absent'}[vote]) || sentence(vote) || 'Not recorded',
    // Only a position explicitly supplied by this vote's source is shown.
    party_position:sentence(v.party_position) || 'Not recorded',
    href:divisionLink(v.division_slug) || (/^au-[a-z0-9-]+$/.test(billKey) ? `/bill/${billKey}` : safeLink(v.source_url)) || `/ask?view=search&q=${encodeURIComponent(title)}`};
  });
}

export function voteTablePage(rows, config, query = {}) {
  return applyQuery(rows, config, query);
}

// Presentation stays outside the core: the contract has no cell-render callback.
function outcomeCell(html) {
  return html.replace(/(<td\b[^>]*data-label="Outcome"[^>]*>)([\s\S]*?)(<\/td>)/g, (_, start, cell, end) => {
    const encoded = cell.match(/<span class="dt-value">([\s\S]*?)<\/span>/)?.[1] || '';
    const word = encoded && encoded !== '—' ? encoded.replace(/&(?:amp|lt|gt|quot|#39);/g,
      entity => ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[entity])) : 'Not recorded';
    const label = statusLabelHTML(word, word === 'Agreed' ? 'done' : 'ended');
    return start + (cell.includes('class="dt-value"') ? cell.replace(/(<span class="dt-value">)[\s\S]*?(<\/span>)/, (_, open, close) => open + label + close) : label) + end;
  });
}
export function voteTableHTML(config, page) {
  let html = dataTableHTML(config, page);
  let row = 0;
  html = html.replace(/(<td\b[^>]*data-primary[^>]*>)([\s\S]*?)(<\/td>)/g, (_, start, cell, end) => {
    const record = page.rows[row++];
    return start + cell + (record?.procedural ? proceduralTagHTML() : '') + end;
  });
  const json = JSON.stringify(config).replace(/</g, '\\u003c').replace(/&/g, '\\u0026');
  return `<div class="vote-table" data-vote-table>${outcomeCell(html)}<script type="application/json" data-vote-config>${json}</script></div>`;
}

const mounted = new Map();
export function mountVoteTables(root = document) {
  for (const [el, handle] of mounted) if (!el.isConnected) { handle.destroy(); mounted.delete(el); }
  for (const el of root.querySelectorAll('[data-vote-table]')) {
    if (mounted.has(el)) continue;
    // The SPA preserves a hidden crawlable answer. Its visible panel owns hydration.
    // Hubs remove the SPA scripts and hydrate their server-rendered table directly.
    if (el.closest('#prerender') && el.ownerDocument.querySelector('script[src^="/app.js"]')) continue;
    const config = JSON.parse(el.querySelector('[data-vote-config]').textContent);
    config.primaryLink = row => safeLink(row.href);
    if (config.pageType === 'sitting') config.primaryLinkCaption = sittingDivisionCaption;
    const table = el.querySelector('[data-datatable]');
    const decorate = () => {
      for (const cell of el.querySelectorAll('td[data-label="Bill or division"]')) {
        const title = cell.querySelector('.dt-value')?.textContent || '';
        if (isProceduralDivision(title)) {
          if (!cell.querySelector('.procedural-tag')) cell.insertAdjacentHTML('beforeend', proceduralTagHTML());
          const value = cell.closest('tr')?.querySelector('td[data-label="Vote"] .dt-value');
          if (value && /^(?:For|Against) the bill$/i.test(value.textContent.trim())) value.textContent = /^For/i.test(value.textContent.trim()) ? 'Aye' : 'No';
        }
      }
      for (const cell of el.querySelectorAll('td[data-label="Outcome"]')) {
        if (cell.querySelector('.ui-status')) continue;
        const value = cell.querySelector('.dt-value') || cell;
        const word = value.textContent.trim();
        value.innerHTML = statusLabelHTML(word, word === 'Agreed' ? 'done' : 'ended');
      }
    };
    const observer = new MutationObserver(decorate);
    const handle = mountDataTable(table, config);
    decorate(); observer.observe(el, {childList:true, subtree:true});
    mounted.set(el, {destroy() {observer.disconnect(); handle.destroy();}});
  }
}
if (typeof document !== 'undefined') {
  const boot = () => {
    mountVoteTables();
    // The app replaces whole panels; disconnected mounts must abort their fetches.
    new MutationObserver(() => mountVoteTables()).observe(document.body, {childList:true, subtree:true});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
}
