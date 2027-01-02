import {panelNotice} from './contract-panels.js?v=beac379faa';
import { applyQuery, dataTableHTML, mountDataTable, mountTableLoaders, parseQuery, pendingPage, serializeQuery } from './datatable.js?v=a72805bf43';
import { shortDate } from './format.js';
/** The contracts page's note under its title (index.html carries it word for
 *  word; the Worker prints it before scripts). From suppliers.json meta: AusTender
 *  notices, one per contract at its latest amendment ("Amendments are not added
 *  together"), awards not expenditure, and a publication window that opens on
 *  8 July 2025 (older notices are only the earlier loader's sample). */
export const CONTRACTS_COVERAGE = 'See what federal agencies agreed to pay suppliers for goods and services. Actual payments can differ.';
const contractGuide = `<nav class="money-shortcuts" aria-label="Browse contracts">
  <a href="/subject/agency">Federal agencies</a>
  <a href="/subject/supplier">Suppliers</a>
  <a href="/money/state-contracts">State and territory contracts</a>
</nav>
<details class="ui-disclosure"><summary>About these contracts</summary>
  <div class="ui-disclosure-body">
    <p>Most notices are from July 2025 onwards. Each contract shows the latest amended value in OPAX’s records. A contract can run for several years. Select a supplier to see that contract in its records. Select the contract title to check <a href="https://www.tenders.gov.au/">AusTender</a> for later amendments using the contract notice number (CN).</p>
    <p>For payments in the ACT, see <a href="/register/act-invoices">ACT paid invoices</a>.</p>
  </div></details>`;
// Pass 5 lane B: references read by what was bought, then by the counterpart.
const referenceTitle = value => !/\s/.test(value) && (/\d/.test(value) || value === value.toUpperCase());
export function contractTitle(contract) {
  const title = String(contract?.title || '').trim();
  const description = String(contract?.description || '').trim();
  const counterpart = contract?.supplier || contract?.agency;
  return description || (title && !referenceTitle(title) ? title : counterpart ? `Contract with ${counterpart}` : 'Untitled contract');
}
export function placeholderContract(contract) {
  const date = String(contract?.start_date || '');
  return (!/^\d{4}-\d{2}-\d{2}/.test(date) || Number(date.slice(0, 4)) <= 1900) && !(Number(contract?.amount) > 0);
}
export function ausTenderURL(row) {
  if (!/^CN[\w.-]+$/i.test(String(row.id || ''))) return null;
  if (row.link_scope !== 'source_register' && typeof row.url === 'string') {
    try {
      const url = new URL(row.url);
      if (url.protocol === 'https:' && /^(?:www\.)?tenders\.gov\.au$/.test(url.hostname)) return url.href;
    } catch {}
  }
  return `https://www.tenders.gov.au/Search/KeywordSearch?keyword=${encodeURIComponent(row.id)}`;
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const noticeNumber = /^CN\d+(?:-[A-Z0-9]+)?$/;
function supplierLink(row) {
  if (!/^s-[a-f0-9]{20}$/.test(row.supplier_id)) return null;
  const path = `/subject/supplier/${row.supplier_id}`;
  return noticeNumber.test(row.id) ? `${path}?t.q=${row.id}` : path;
}
const contractDate = date => /^\d{4}-\d{2}-\d{2}/.test(date) && Number(date.slice(0, 4)) > 1900 ? date.slice(0, 10) : null;
const noticeDate = date => contractDate(date) ? shortDate(date) : '';
// The table also finds partial matches. Only an exact notice on this supplier's
// profile can replace the largest award in the page introduction.
export function supplierNoticeHTML(contracts, search) {
  const id = search?.trim().toUpperCase();
  if (!noticeNumber.test(id)) return '';
  const award = contracts.find(c => c.id === id && !placeholderContract(c));
  if (!award) return '<p class="ui-lede">No exact match for this contract number in OPAX’s records for this supplier.</p>';
  const panel = panelNotice(award);
  const url = ausTenderURL(award);
  const action = new URL(url).pathname.toLowerCase().startsWith('/search/') ? 'Find' : 'Read notice';
  const start = noticeDate(award.start_date), end = noticeDate(award.end_date);
  const term = start && end ? `${start} to ${end}` : start ? 'Start date ' + start : end ? 'End date ' + end : '';
  const value = Number.isFinite(award.amount) ? award.amount.toLocaleString('en-AU', {
    style: 'currency', currency: 'AUD', minimumFractionDigits: Number.isInteger(award.amount) ? 0 : 2,
  }) : 'Not recorded';
  return `<section class="ui-lede ui-card" data-contract-notice>
    <h2 class="ui-card-title">${esc(panel ? panel.name : contractTitle(award))}</h2>
    <p class="ui-card-text">${esc([award.agency, term].filter(Boolean).join(' · '))}</p>
    ${panel
      ? `<p class="ui-card-text">Panel estimate <strong>${value}</strong></p>
         <p class="ui-card-text">The notice covers participating agencies and gives no amount for an individual airline.</p>`
      : `<p class="ui-card-text">Recorded award value <strong>${value}</strong>. Actual payments can differ.</p>`}
    <p class="ui-card-text"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${action} ${id} on AusTender</a></p>
  </section>`;
}
/** Procurement projection uses the source identity and readable title. */
export function contractRows(contracts) {
  return contracts.filter(contract => !placeholderContract(contract)).map(contract => {
    const row = {id: String(contract.id || ''), title: contractTitle(contract), agency: String(contract.agency || 'Not recorded'),
      amount: Number(contract.amount) || 0, start_date: contractDate(contract.start_date), end_date: contractDate(contract.end_date),
      supplier_id: contract.supplier_id || null, url: contract.url || null, link_scope: contract.link_scope || null};
    const panel = panelNotice(contract);
    if (panel) row.value_basis = panel.basis;
    row.url = ausTenderURL(row);
    return row;
  });
}
export function contractsTableConfig({supplierId, rows, count = rows?.length || 0} = {}) {
  const client = Boolean(supplierId) && count <= 2000 && Array.isArray(rows);
  return {
    id: supplierId ? 'supplier-contracts-table' : 'contracts-table', caption: 'Contracts', pageType: supplierId ? 'supplier' : 'contracts',
    ...(!supplierId && {searchGuide: {
      hint: 'Supplier, agency or contract', nouns: ['contract', 'contracts'], label: 'Example contract searches',
      links: query => query.q || query.filters ? [] : ['Road safety', 'Cleaning', 'Health'].map(label => ({
        label, href: '/money/contracts?' + serializeQuery({...query, page:1, q:label}, 't'),
      })),
    }}),
    columns: [
      {key: 'title', label: 'Title', type: 'text', primary: true},
      ...(supplierId ? [] : [{key:'supplier', label:'Supplier', type:'text', href:supplierLink}]),
      {key: 'agency', label: 'Agency', type: 'category', facet: 'multi'},
      {key: 'amount', label: 'Value', type: 'money', bar: true, facet: 'range'},
      {key: 'start_date', label: 'Start date', type: 'date'},
      {key: 'end_date', label: 'End date', type: 'date'},
      {key: 'id', label: 'CN id', type: 'text'},
      {key: 'value_basis', label: 'Value basis', type: 'text', sortable: false},
    ],
    ...(client ? {rows} : {source: {endpoint: '/api/table/contracts', ...(supplierId ? {params: {supplier: supplierId}} : {})}}),
    columnsVisible: ['title', ...(supplierId ? [] : ['supplier']), 'agency', 'amount', 'start_date', 'end_date'], pageSize: 50,
    defaultSort: {key: supplierId ? 'start_date' : 'amount', dir: 'desc'}, urlKey: 't',
    primaryLink: ausTenderURL,
    primaryLinkCaption: (row, link) => {
      const label = new URL(link).pathname.toLowerCase().startsWith('/search/')
        ? `Search AusTender for ${row.id}` : `AusTender notice ${row.id}`;
      return row.value_basis ? row.value_basis + ' ' + label : label;
    },
    phone: {figure: ['amount'], meta: [...(supplierId ? [] : ['supplier']), 'agency',
      {key:'start_date', label:'Start'}, {key:'end_date', label:'End'}]},
    export: {filename: supplierId ? 'supplier-contracts.csv' : 'contracts.csv'},
  };
}
export function publicContractQuery(params) {
  const query = parseQuery(params, 't');
  if (params.get('contract') && !params.has('t.q')) query.q = params.get('contract');
  return query;
}
const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
export function supplierContractsHTML(contracts, id, params) {
  const rows = contractRows(contracts.map(c => ({...c, supplier_id: id}))).sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')) || Number(b.amount) - Number(a.amount));
  const config = contractsTableConfig({supplierId: id, rows, count: contracts.length});
  return contractsTableHTML(config, applyQuery(rows, config, publicContractQuery(params)), {supplierId: id, count: contracts.length});
}
export async function contractsHubHTML(loadPage, params) {
  const config = contractsTableConfig();
  const query = publicContractQuery(params);
  const url = '/money/contracts?' + serializeQuery(query, 't');
  return contractsTableHTML(config, await loadPage(query), {url});
}
export function contractsTableHTML(config, page, {supplierId, count, url} = {}) {
  const seed = {supplierId: supplierId || null, count, rows: config.rows, page};
  return `<div data-contracts-table>${supplierId ? '':contractGuide}${dataTableHTML(config, page, url)}<script type="application/json" data-contracts-seed>${json(seed)}</script></div>`;
}
export async function mountContractsTable(el, {supplierId, count, seed, signal, params, onSearch} = {}) {
  if (seed) {
    const node = el.ownerDocument.querySelector('#prerender [data-contracts-seed]');
    if (node && JSON.parse(node.textContent).supplierId === (supplierId || null)) node.closest('[data-contracts-table]')?.remove();
  }
  const state = new URLSearchParams(params || location.search);
  const legacy = state.get('contract');
  state.delete('contract');
  if (legacy && !state.has('t.q')) state.set('t.q', legacy);
  history.replaceState(history.state, '', location.pathname + (state.size ? '?' + state : '') + location.hash);
  if (signal?.aborted) return {destroy() {}};
  if (!seed) {
    // The table's frame and loader hold the place while the records are fetched (a supplier's run may take several pages).
    const waiting = contractsTableConfig({supplierId});
    el.innerHTML = dataTableHTML(waiting, pendingPage(waiting), location.href);
    el.querySelector('[data-datatable]')?.setAttribute('aria-busy', 'true');
    mountTableLoaders(el);
    const query = new URLSearchParams(supplierId && count <= 2000 ? '' : serializeQuery(parseQuery(state, 't')));
    if (supplierId) query.set('supplier', supplierId);
    query.set('pageSize', '200');
    const response = await fetch(`/api/table/contracts?${query}`, {signal});
    if (!response.ok) throw Error('The contract records could not be loaded.');
    const page = await response.json();
    seed = {page};
    if (supplierId && count <= 2000) {
      const rows = [...page.rows];
      for (let n = 2; rows.length < page.total; n++) {
        query.set('page', String(n));
        const response = await fetch(`/api/table/contracts?${query}`, {signal});
        if (!response.ok) throw Error('The contract records could not be loaded.');
        const next = await response.json();
        if (!next.rows.length) break;
        rows.push(...next.rows);
      }
      seed.rows = rows;
    }
  }
  if (signal?.aborted) return {destroy() {}};
  const config = contractsTableConfig({supplierId, rows: seed.rows, count});
  el.innerHTML = dataTableHTML(config, seed.page || pendingPage(config), location.href);
  return mountDataTable(el.querySelector('[data-datatable]'), config, {onSearch});
}
