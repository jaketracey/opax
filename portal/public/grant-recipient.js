import {agreementStart, qldSource, selectedExpenditure} from './grant-expenditure.js?v=c957980d88';
import {publishedAbn} from './abn.js?v=1ad95f42ac';
import {hydrateRecordCore} from './record-core.js';
import {recipientMetaLine} from './record-core-content.js';
import {renderNotFound} from './not-found.js';
import {donorDisclosure,donorLookup,donorDisplayText,donorLabelHTML} from './donor-disclosure.js?v=2fc9bfa365';
import {loadDonorViewIndex} from './donor-views.js?v=890db601f8';
import {partyUrl} from './canonical-urls.js?v=3248d0175f';
// "Next in the record" (next-steps.js) is optional: asked for as the page loads, and the page is whole without it.
let nextSteps = null;
const nextStepsReady = import('./next-steps.js?v=50cdde99ec').then(module => { nextSteps = module; }, () => {});
import { fileKey, kindLabel, grantRecipientUrl, donorBlocs, govShare, noReceiptMatch } from './grants.js?v=4b1f088079';

const MONEY = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const NUMBER = new Intl.NumberFormat('en-AU');
const JURISDICTIONS = { federal: 'Commonwealth', qld: 'Queensland' };
const SOURCES = { federal: 'https://www.grants.gov.au/', qld: qldSource };
const REGISTERS = { qld: 'Queensland electoral returns', vic: 'Victorian electoral returns', tas: 'Tasmanian electoral returns' };
const money = value => MONEY.format(Number(value) || 0);
/** The site's short money form ("$602.2m"); the exact figure goes in the element's title. */
export const compactMoney = value => {
  const n = Number(value) || 0;
  for (const [scale, suffix] of [[1e9, 'bn'], [1e6, 'm'], [1e3, 'k']]) {
    if (Math.abs(n) >= scale) return `${n < 0 ? '−' : ''}$${(Math.round(Math.abs(n) / (scale / 10)) / 10).toFixed(1).replace(/\.0$/, '')}${suffix}`;
  }
  return money(n);
};
/** The source runs an acronym into the next word ("(MRFF)Accelerated"); shown with its space. */
export const spaced = value => String(value ?? '').replace(/\)(?=[A-Za-z])/g, ') ');
/** One award's value: "$0 (as published)" when the source records $0.00, never a silent $0 for a missing value (search-hubs-008). */
export const awardMoney = value => value === 0 ? '$0 (as published)' : value == null || value === '' || !Number.isFinite(Number(value)) ? 'Value not recorded' : money(value);
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = String(text);
  if (className) element.className = className;
  return element;
};
const link = (href, text, className) => {
  const element = node('a', text, className); element.href = href; return element;
};
const section = (title, id) => {
  const element = node('section', null, 'grant-recipient-section'); element.id = id;
  const heading = node('h2', title); element.append(heading); return element;
};
function definitionList(entries) {
  const list = node('dl', null, 'grant-recipient-facts');
  for (const [label, value] of entries) {
    if (value == null || value === '') continue;
    const row = node('div'); row.append(node('dt', label), node('dd', value)); list.append(row);
  }
  return list;
}
function scrollableTable(table) {
  const region = node('div', null, 'table-scroll');
  region.setAttribute('role', 'region');
  region.setAttribute('aria-label', table.caption.textContent);
  region.tabIndex = 0;
  // WebKit can focus a scrolling region without moving it on arrow keys.
  region.addEventListener('keydown', event => {
    if (event.target !== region || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || region.scrollWidth <= region.clientWidth) return;
    event.preventDefault();
    region.scrollLeft += event.key === 'ArrowRight' ? 40 : -40;
  });
  region.append(table);
  return region;
}
function valueTable(title, rows, nameFor = value => node('span', value)) {
  const table = node('table', null, 'grant-recipient-table');
  table.append(node('caption', title));
  const head = node('thead'), hr = node('tr');
  for (const label of ['Record', 'Value (AUD)']) { const th = node('th', label); th.scope = 'col'; hr.append(th); }
  head.append(hr); table.append(head);
  const body = node('tbody');
  for (const [name, value] of rows) {
    const row = node('tr'), th = node('th'), td = node('td', money(value));
    th.scope = 'row'; th.append(nameFor(name)); row.append(th, td); body.append(row);
  }
  table.append(body); return scrollableTable(table);
}
function financialYears(years, title = 'Value by financial year') {
  const table = node('table', null, 'grant-recipient-table'); table.append(node('caption', title));
  const head = node('thead'), hr = node('tr');
  for (const label of ['Financial year', 'Value (AUD)', 'Records']) { const th = node('th', label); th.scope = 'col'; hr.append(th); }
  head.append(hr); table.append(head);
  const body = node('tbody');
  for (const [year, [value, count]] of Object.entries(years).sort(([a], [b]) => b.localeCompare(a))) {
    const row = node('tr'), th = node('th', year); th.scope = 'row';
    row.append(th, node('td', money(value)), node('td', NUMBER.format(count))); body.append(row);
  }
  table.append(body); return scrollableTable(table);
}
function donorYears(years) {
  const rows = [];
  for (const [party, entries] of Object.entries(years || {})) for (const [year, value] of Object.entries(entries)) rows.push([`${year} · ${party}`, value]);
  return rows.sort(([a], [b]) => b.localeCompare(a));
}
export function recipientProgramMatches(programs, label) {
  return (programs || []).filter(program => program.key && (program.n === label || program.id === label));
}
// Federal labels can repeat across published and unlisted rounds. The export
// supplies pid only when this recipient's award appears on the target page.
export function recipientAwardProgram(programs, award) {
  return award.pid ? programs?.find(program => program.key && program.id === award.pid) : undefined;
}
export function recipientSourceUrl(jurisdiction, grant) {
  if (jurisdiction !== 'federal') return SOURCES.qld;
  return grant.guid ? `https://www.grants.gov.au/Ga/Show/${encodeURIComponent(grant.guid)}`
    : `https://www.grants.gov.au/Ga/ListResult?Type=Ga&AgencyStatus=-1&GaId=${encodeURIComponent(grant.id || '')}`;
}

export function mountGrantRecipient(container, { jurisdiction, id, onTitle = () => {}, manageFocus = false }) {
  const aborter = new AbortController();
  let destroyed = false, downloadUrl;
  let donorIndex=new Map();
  const root = node('article', null, 'grant-recipient-page');
  root.setAttribute('aria-busy', 'true');
  const skeleton = container.querySelector('.grant-recipient-page');
  if (skeleton) root.append(...skeleton.childNodes); else root.append(node('p', 'Loading recipient records…', 'status'));
  container.replaceChildren(root);
  const alive = () => !destroyed && root.isConnected;
  const get = async path => {
    const response = await fetch(path, { signal: aborter.signal, cache:"no-cache" });
    if (!response.ok) throw new Error(response.status === 404 ? 'not-found' : 'unavailable');
    return response.json();
  };
  const programReference = (programs, label) => {
    const matches = recipientProgramMatches(programs, label);
    if (!matches.length) return node('span', spaced(label));
    if (matches.length === 1) return link(`/money/grants?${new URLSearchParams({ jur: jurisdiction, program: matches[0].id })}`, spaced(label));
    // A label shared by many program rounds names them behind one disclosure, not a column of ids.
    const group = node('span', null, 'grant-recipient-program-options'); group.append(node('span', spaced(label)));
    const rounds = node('details', null, 'grant-recipient-program-rounds'), list = node('span');
    rounds.append(node('summary', `${NUMBER.format(matches.length)} program rounds`));
    for (const match of matches) list.append(link(`/money/grants?${new URLSearchParams({ jur: jurisdiction, program: match.id })}`, `Program ${spaced(match.id)}`));
    rounds.append(list); group.append(rounds);
    return group;
  };
  function render(data, index) {
    root.replaceChildren(); root.removeAttribute('aria-busy');
    const params = new URLSearchParams(location.search);
    const expenditure = selectedExpenditure(jurisdiction, params, data);
    if (params.has('expenditure') && !expenditure) {
      const heading = node('h1', 'Expenditure record not found');
      heading.tabIndex = -1;
      root.append(heading, node('p', 'This spending record is unavailable for this recipient.'),
        link('/money/grants?jur=qld', 'Browse Queensland spending'));
      onTitle(heading.textContent);
      if (manageFocus) heading.focus({ preventScroll: true });
      return;
    }
    const coreActive = hydrateRecordCore('recipient',data,{jurisdiction});
    const qld = jurisdiction === 'qld', recordNoun = qld ? 'expenditure rows' : 'award records';
    // The shared record header: the title, then one meta line under it.
    const header = node('div', null, 'grant-recipient-header');
    // When the server's record core leads the page, it is the header; the meta line belongs under the client's own title.
    const title = node('h1', data.n); title.tabIndex = -1;
    if (!coreActive) header.append(title, node('p', recipientMetaLine(jurisdiction, data.k), 'grant-recipient-meta'));
    header.append(node('p', qld
      ? 'Published annual expenditure, including grants, service agreements and other assistance.'
      : 'Published Commonwealth grant awards. Award values do not establish payments received.', 'grant-recipient-intro'));
    const actions = node('nav', null, 'grant-recipient-actions'); actions.setAttribute('aria-label', 'Recipient actions');
    actions.append(link(`/ask?view=search&q=${encodeURIComponent('"' + data.n + '"')}`, 'Search parliamentary records'));
    if(data.d){const href=donorDisclosure(donorIndex.get(data.d.n.toLowerCase()) || {label:data.d.n}).href;if(href)actions.append(link(href,'View receipt source profile'));}
    downloadUrl = URL.createObjectURL(new Blob([JSON.stringify({ ...data, source_url: SOURCES[jurisdiction], source_meta: index.meta }, null, 2)], { type: 'application/json' }));
    const download = link(downloadUrl, 'Download recipient records (JSON)'); download.download = `${jurisdiction}-${fileKey(id)}.json`; actions.append(download);
    root.append(header);
    const grants = Array.isArray(data.grants) ? data.grants : [];
    const selectedId = qld ? expenditure?.id : params.get('award');
    const selectedIndex = selectedId ? grants.findIndex(g => g.id === selectedId) : -1;
    if (expenditure) {
      const featured = section(`Queensland spending · ${expenditure.fy || 'Year not recorded'}`, 'featured-award');
      featured.append(node('p', awardMoney(expenditure.v), 'grant-recipient-award-value'));
      if (expenditure.n) featured.append(node('p', expenditure.n));
      featured.append(definitionList([
        ['OPAX row ID', expenditure.id], ['Agency', expenditure.ag], ['Program', expenditure.pr],
        ['Agreement start', agreementStart(expenditure)], ['Electorate', expenditure.el],
      ]));
      featured.append(node('p', 'This row shows spending for one financial year. The agreement can appear in other years. Use the OPAX ID to find this row in the current collection.', 'grant-recipient-note'));
      const source = link(qldSource, 'Open the Queensland source dataset', 'grant-recipient-source-link');
      source.target = '_blank'; source.rel = 'noopener';
      featured.append(source);
      root.append(featured, actions);
    } else if (selectedIndex >= 0) {
      const award = grants[selectedIndex], featured = section(`Grant award ${award.id}`, 'featured-award');
      featured.append(node('p', awardMoney(award.v), 'grant-recipient-award-value'), node('p', award.desc || award.n));
      featured.append(definitionList([['Recipient', data.n], ['Agency', award.ag], ['Agreement starts', award.s], ['Financial year', award.fy], ['Program', award.pr]]));
      featured.append(node('p', 'Published award value, not evidence of payments received.', 'grant-recipient-note'));
      const original = link(recipientSourceUrl(jurisdiction, award), award.guid ? 'Read the original GrantConnect award' : `Search GrantConnect for ${award.id}`, 'grant-recipient-source-link'); original.target = '_blank'; original.rel = 'noopener'; featured.append(original);
      const program = recipientAwardProgram(index.programs, award);
      if (program) {
        const compare = node('p', null, 'grant-recipient-note');
        compare.append(link(`/money/grants?${new URLSearchParams({ jur: jurisdiction, program: program.id })}`, 'Compare awards in this program'));
        featured.append(compare);
      }
      root.append(featured, actions);
    } else header.append(actions);
    const metrics = node('dl', null, 'grant-recipient-metrics');
    for (const [label, value, exact] of [[qld ? 'Published expenditure' : 'Published award value', compactMoney(data.t), money(data.t)], [recordNoun, NUMBER.format(data.c)], ['Financial years', data.y0 === data.y1 ? data.y0 : `${data.y0 || '—'} to ${data.y1 || '—'}`]]) {
      const item = node('div'), figure = node('dd', value); if (exact && exact !== value) figure.title = exact;
      item.append(node('dt', label), figure); metrics.append(item);
    }
    if (!coreActive) root.append(metrics);
    const jump = node('nav', null, 'grant-recipient-jump'); jump.setAttribute('aria-label', 'On this recipient page');
    for (const [label, anchor] of [['Records', 'recipient-records'], ['Breakdown', 'recipient-breakdown'], ['Identity', 'recipient-identity'], ['Donor registers', 'recipient-donations'], ['Sources', 'recipient-sources']]) jump.append(link('#' + anchor, label));
    root.append(jump);
    // Where this record leads, from the bundle already read: its programs, its agencies, its other jurisdiction.
    // The server's record core carries the same block above its list; an in-app visit has no core, so it is drawn here.
    if (!coreActive && nextSteps) root.insertAdjacentHTML('beforeend', nextSteps.nextStepsHTML(nextSteps.recipientNextSteps(data, { jurisdiction, programs: index.programs || [],
      otherHref: jur => JURISDICTIONS[jur] ? grantRecipientUrl(jur, id) : '', jurisdictionName: jur => JURISDICTIONS[jur] }), { pageType: 'recipient', id: 'recipient-next' }));
    const layout = node('div', null, 'grant-recipient-layout'), main = node('div'), aside = node('aside');
    if (!coreActive) {
    const records = section(qld ? 'Expenditure records' : 'Grant awards', 'recipient-records');
    const omitted = Math.max(Number(data.more) || 0, Number(data.c) - grants.length);
    records.append(node('p', omitted > 0
      ? `The ${NUMBER.format(grants.length)} largest of ${NUMBER.format(data.c)} ${recordNoun} are listed here. ${NUMBER.format(omitted)} more are included in the total but are not listed individually.`
      : `All ${NUMBER.format(grants.length)} ${recordNoun} for this recipient, largest value first.`, 'grant-recipient-note'));
    let page = selectedIndex >= 0 ? Math.floor(selectedIndex / 20) : 0;
    const list = node('ol', null, 'grant-recipient-records'), pagination = node('nav', null, 'grant-recipient-pagination');
    pagination.setAttribute('aria-label', 'Recipient record pages');
    function renderRecords(focus = false) {
      list.replaceChildren(); list.start = page * 20 + 1;
      for (const grant of grants.slice(page * 20, page * 20 + 20)) {
        const item = node('li'), heading = node('div', null, 'grant-recipient-record-heading');
        heading.append(node('h3', spaced(grant.n || grant.pr || grant.id)), node('strong', awardMoney(grant.v)));
        item.append(heading);
        if (grant.desc) item.append(node('p', grant.desc, 'grant-recipient-description'));
        const metadata = [grant.ag, grant.cat].filter(Boolean);
        if (metadata.length) item.append(node('p', metadata.join(' · '), 'grant-recipient-note'));
        const program = !qld && recipientAwardProgram(index.programs, grant);
        if (program || (grant.pr && (qld || grant.pr !== grant.n))) {
          const p = node('p', null, 'grant-recipient-note');
          if (program) p.append(link(`/money/grants?${new URLSearchParams({ jur: jurisdiction, program: program.id })}`, spaced(grant.pr || program.n)));
          else p.append(qld ? programReference(index.programs, grant.pr) : spaced(grant.pr));
          item.append(p);
        }
        item.append(definitionList([['Record', grant.id], ['Financial year', grant.fy], ['Start date', grant.s], ['Approval date', grant.a], ['Selection process', grant.sel], ['Electorate', grant.el], ['Ad hoc / one-off', grant.adhoc ? 'Yes' : null]]));
        const source = link(recipientSourceUrl(jurisdiction, grant), qld ? 'View source dataset' : grant.guid ? 'View original award' : `Find ${grant.id} on GrantConnect`, 'grant-recipient-source-link');
        source.target = '_blank'; source.rel = 'noopener'; item.append(source);
        if (qld || !grant.guid) item.append(node('p', qld ? 'Dataset provenance; an individual record link is not published.' : 'A direct award link is not available; this opens an award-ID search.', 'grant-recipient-source-note'));
        list.append(item);
      }
      pagination.replaceChildren();
      if (grants.length > 20) {
        const previous = node('button', 'Previous'), next = node('button', 'Next'); previous.type = next.type = 'button';
        previous.disabled = page === 0; next.disabled = (page + 1) * 20 >= grants.length;
        const status = node('span', `${page * 20 + 1}–${Math.min((page + 1) * 20, grants.length)} of ${grants.length} listed records`); status.setAttribute('aria-live', 'polite');
        previous.addEventListener('click', () => { page--; renderRecords(true); }); next.addEventListener('click', () => { page++; renderRecords(true); });
        pagination.append(previous, status, next);
      }
      if (focus) { const heading = list.querySelector('h3'); if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); heading.scrollIntoView({ block: 'start' }); } }
    }
    renderRecords(); records.append(list, pagination); main.append(records);
    }
    const breakdown = section('Funding breakdown', 'recipient-breakdown');
    breakdown.append(node('p', 'Agency, program and electorate lists show the largest entries only. They can be partial and should not be added together as a complete total.', 'grant-recipient-note'));
    if (Object.keys(data.by || {}).length) breakdown.append(financialYears(data.by, qld ? 'Expenditure by financial year' : 'Award value by financial year'));
    if (data.agencies?.length) breakdown.append(valueTable('By agency', data.agencies));
    if (data.programs?.length) {
      breakdown.append(valueTable('By program', data.programs, label => qld ? programReference(index.programs, label) : node('span', spaced(label))));
      breakdown.append(node('p', qld
        ? 'Program links match published catalogue labels. Check the program records to confirm membership.'
        : 'These totals group awards by their published labels. A label can cover several funding rounds.', 'grant-recipient-note'));
    }
    if (Object.keys(data.sel || {}).length) breakdown.append(valueTable('Selection process, where recorded', Object.entries(data.sel)));
    if (data.el?.length) breakdown.append(valueTable('By federal electorate, where recorded', data.el));
    breakdown.append(definitionList([['Ad hoc / one-off value', money(data.adhoc)], ['Share of total', data.t > 0 ? `${((Number(data.adhoc) || 0) / data.t * 100).toFixed(1)}%` : '—']]));
    main.append(breakdown);
    const identity = section('Recipient identity', 'recipient-identity');
    const abn = publishedAbn(data.abn);
    const registration = abn?.valid ? data.abr : null;
    identity.append(definitionList([['Recipient kind', kindLabel(data.k)], ['ABN', abn?.text ?? 'Not published'], ['ABN source', data.abn_method === 'source' ? 'Published source record' : null], ['Registered name', registration?.name], ['ABN status', registration?.status === 'ACT' ? 'Active' : registration?.status === 'CAN' ? 'Cancelled' : null], ['State', registration?.state], ['Postcode', registration?.postcode]]));
    if (abn?.valid) { const abr = link(`https://abr.business.gov.au/ABN/View?abn=${encodeURIComponent(abn.number)}`, 'View Australian Business Register'); abr.target = '_blank'; abr.rel = 'noopener'; identity.append(abr); }
    if (data.aliases?.length) { identity.append(node('h3', 'Names in the records')); const names = node('ul', null, 'grant-recipient-aliases'); for (const alias of data.aliases) names.append(node('li', alias)); identity.append(names); }
    // contracts-grants-011: a source name that shares nothing with the ABN holder's name stays attributed by ABN, labelled, and is not a search name
    if (data.names_differ?.length) { identity.append(node('h3', 'Source names that differ from the ABN holder')); identity.append(node('p', 'Some records filed under this ABN give a different organisation name. They are counted here because the source pairs them with this ABN.', 'grant-recipient-note')); const names = node('ul', null, 'grant-recipient-aliases'); for (const alias of data.names_differ) names.append(node('li', alias)); identity.append(names); }
    aside.append(identity);
    // Charity register, AIS and ATO tax transparency, by the recipient's ABN only (no ABN: no block).
    const taxCharity = node('section', null, 'grant-recipient-section'); taxCharity.hidden = true; aside.append(taxCharity);
    if (abn?.valid) import('/tax-charity.js?v=tax-charity-20260929c').then(m => m.mountTaxCharity(taxCharity, { abn: abn.number, alive: () => !destroyed && taxCharity.isConnected })).catch(() => taxCharity.remove());
    else taxCharity.remove();
    const donations = section('In the receipt registers', 'recipient-donations');
    if (data.d) {
      const donor = data.d;
      const disclosed=donorIndex.get(donor.n.toLowerCase()) || {label:donor.n,returnReferences:[{return_type:'AEC disclosure return',year:donor.y0,url:'https://transparency.aec.gov.au/'}]};
      donations.append(node('p',donorDisplayText(disclosed)));
      if(donor.aec>0){
        donations.append(node('h3','AEC returns'),node('p',`${money(donor.aec)} disclosed${donor.y0 ? `, ${donor.y0}–${donor.y1 || donor.y0}` : ''}.`));
        donations.append(valueTable('Disclosed by party',Object.entries(donor.p || {}).sort((a,b)=>b[1]-a[1]),name=>link(partyUrl(name),name)));
        const years=donorYears(donor.py);if(years.length)donations.append(valueTable('AEC party returns by year',years));
      }
      for (const [jur, register] of Object.entries(donor.st || {})) {
        donations.append(node('h3', REGISTERS[jur] || jur), ((text)=>node('p',text))(`${''}${money(register.t)} in ${NUMBER.format(register.c || 0)} receipt records.`));
        donations.append(valueTable('Disclosed by party', Object.entries(register.p || {}).sort((a,b) => b[1] - a[1]), name => link(partyUrl(name), name)));
        const years = donorYears(register.py); if (years.length) donations.append(valueTable('State party returns by year', years));
      }
      if (!(donor.aec > 0) && !Object.keys(donor.st || {}).length) donations.append(node('p', 'Listed in the register, with no receipts to a party in the exposed returns.'));
      if (!qld) {
        const blocs = donorBlocs(donor, index.meta?.blocs || {});
        if (blocs.size) {
          const timing = govShare(grants, index.meta?.government || [], new Set(blocs.keys()));
          donations.append(node('p', `${(timing.share * 100).toFixed(1)}% of the award value listed on this page (${money(timing.dollars)}) has a start date, or financial-year proxy, when a party that disclosed receipts from this organisation was in government. This describes timing only, not influence or preferential treatment.`, 'grant-recipient-note'));
        }
      }
      donations.append(node('p', 'AEC and state figures are shown separately because AEC returns include state branch receipts. Recorded receipts and grants do not establish influence.', 'grant-recipient-note'));
    } else donations.append(node('p', noReceiptMatch(data.k)));
    aside.append(donations);
    if (data.other && JURISDICTIONS[data.other.jur]) {
      const other = section('Other jurisdiction', 'recipient-other');
      other.append(node('p', `${money(data.other.t)} in ${NUMBER.format(data.other.c)} ${data.other.jur === 'qld' ? 'Queensland annual expenditure rows' : 'Commonwealth award records'}.`), link(grantRecipientUrl(data.other.jur, id), `View ${JURISDICTIONS[data.other.jur]} recipient page`)); aside.append(other);
    }
    const provenance = section('Sources and coverage', 'recipient-sources');
    provenance.append(node('p', qld ? 'Queensland Government Investment Portal consolidated expenditure data. A funding agreement may appear once in each financial year paid. Counts are expenditure rows, not distinct grants.' : 'GrantConnect published awards, using current varied values where available. An aggregate award can cover multiple recipients. Values are not evidence of payments received.'));
    const original = link(SOURCES[jurisdiction], qld ? 'Open Queensland source dataset' : 'Open GrantConnect'); original.target = '_blank'; original.rel = 'noopener'; provenance.append(original);
    provenance.append(definitionList([['Coverage', index.meta?.coverage], ['Published data generated', index.meta?.generated], ['Licence', index.meta?.licence], ['Rows available here', `${grants.length} of ${data.c}`]]));
    provenance.append(node('p', 'Summaries cover the published recipient total; individual records may cover only the largest entries. Source websites can change or be temporarily unavailable.', 'grant-recipient-note')); aside.append(provenance);
    layout.append(main, aside); root.append(layout);
    onTitle(expenditure ? data.n + ' · ' + expenditure.id : data.n);
    if (manageFocus) (coreActive ? document.querySelector('#prerender h1') : title)?.focus({ preventScroll: true });
    const anchor = document.getElementById(location.hash.slice(1));
    if (anchor && root.contains(anchor)) requestAnimationFrame(() => { if (alive()) anchor.scrollIntoView({ block: 'start' }); });
  }
  async function load() {
    try {
      if (!JURISDICTIONS[jurisdiction] || !id) throw new Error('not-found');
      const [index,loadedDonors] = await Promise.all([get(`/graph/grants.${jurisdiction}.json`),loadDonorViewIndex(),nextStepsReady]);
      donorIndex=loadedDonors;
      const entry = index.recipients?.find(recipient => recipient.id === id);
      if (!entry || !Number.isInteger(entry.sh)) throw new Error('not-found');
      const bundle = await get(`/grants/${jurisdiction}/shard-${String(entry.sh).padStart(2, '0')}.json`);
      const data = bundle[fileKey(id)];
      if (!data || data.id !== id || typeof data.n !== 'string' || !Array.isArray(data.grants)) throw new Error('not-found');
      if (alive()) render(data, index);
    } catch (error) {
      if (!alive() || error.name === 'AbortError') return;
      root.replaceChildren(); root.removeAttribute('aria-busy');
      if (error.message === 'not-found') {
        // No recipient at this address: the one not-found block (not-found.js), never the raw id.
        const heading = renderNotFound(root, { kind: 'recipient', slug: id, headingId: 'grant-recipient-title' });
        onTitle('Not found');
        if (manageFocus) heading?.focus({ preventScroll: true });
        return;
      }
      const heading = node('h1', error.message === 'not-found' ? 'Recipient not found' : 'Recipient records could not load'); heading.tabIndex = -1;
      const message = node('p', error.message === 'not-found' ? 'No grant records for this recipient in this jurisdiction.' : 'The published records are temporarily unavailable. Try loading them again.'); message.setAttribute('role', 'alert'); root.append(heading, message);
      if (error.message !== 'not-found') { const retry = node('button', 'Try again', 'primary'); retry.type = 'button'; retry.addEventListener('click', () => { root.setAttribute('aria-busy', 'true'); retry.disabled = true; retry.textContent = 'Loading…'; load(); }); root.append(retry); }
      root.append(link('/money/grants', 'Browse government grants')); onTitle(heading.textContent);
      if (manageFocus) heading.focus({ preventScroll: true });
    }
  }
  const ready = load();
  return { ready, destroy() { destroyed = true; aborter.abort(); if (downloadUrl) URL.revokeObjectURL(downloadUrl); root.remove(); } };
}
