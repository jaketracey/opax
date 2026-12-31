import { guardTableURL, mountDataTable, serializeQuery } from './datatable.js?v=a72805bf43';

export const STATE_CONTRACTS_PATH = '/money/state-contracts';
export const STATE_CONTRACTS_ENDPOINT = '/api/table/state-contracts';
export const stateContractHref = id => STATE_CONTRACTS_PATH + '?' + new URLSearchParams({record: id});
const recordLink = row => typeof row.id === 'string' && row.id ? stateContractHref(row.id) : null;
const text = (key, label) => ({ key, label, type: 'text' });
const facet = (key, label) => ({ key, label, type: 'category', facet: 'multi' });

// The original award_date field is the common sort key. The source collection
// determines what happened on that day, even within a single jurisdiction.
export function stateContractDateBasis(id) {
  if (typeof id !== 'string') return 'Record date';
  if (/^(vic:buying-for-victoria|nsw:homes):/.test(id)) return 'Contract start';
  if (id.startsWith('nsw:etendering:')) return 'Notice date';
  if (id.startsWith('act:pfs5-8d64:')) return 'Execution date';
  if (/^(wa:announcement|nt:tgen):/.test(id)) return 'Announcement date';
  if (/^(wa:tenders-wa|nt:qtol):/.test(id) || /^tas:\d+$/.test(id) || /^qld:[0-9a-f]{40}$/.test(id)) return 'Award date';
  return 'Record date';
}

export const stateContractColumns = [
  { ...text('title', 'Contract'), primary: true },
  text('supplier', 'Supplier'),
  facet('agency', 'Agency'),
  facet('jurisdiction', 'Jurisdiction'),
  { key: 'amount', label: 'Disclosed value', type: 'money', facet: 'range' },
  { key: 'award_date', label: 'Record date', type: 'date', basisKey: 'date_basis' },
  { key: 'start_date', label: 'Contract start', type: 'date' },
  { key: 'end_date', label: 'End date', type: 'date' },
  { ...facet('financial_year', 'Financial year'), sortable: true, hideWhenConstant: false },
  text('contract_number', 'Contract number'),
  text('value_basis', 'Value basis'),
  text('procurement_method', 'Procurement method'),
  text('contract_type', 'Contract type'),
  text('unspsc', 'UNSPSC category'),
  text('price_type', 'Price type'),
  text('published_status', 'Published status'),
  { key: 'status_date', label: 'Status as at', type: 'date' },
  { key: 'submissions', label: 'Submissions received', type: 'count' },
  text('supplier_abn', 'Published ABN'),
  text('description', 'Description'),
  { ...text('id', 'Record ID'), sortable: false },
  { ...text('url', 'Source'), sortable: false },
  { key: 'detail_captured', label: 'Detail archive date', type: 'date', sortable: false },
  { ...text('detail_url', 'Additional source'), sortable: false },
  { ...text('date_basis', 'Date basis'), sortable: false, computed: true },
];

export const stateContractsTableConfig = (jurisdictions = []) => ({
  id: 'state-contracts-table', caption: 'State and territory contract disclosures', pageType: 'state-contracts',
  // Keep a valid jurisdiction selected even if a search has no matches there.
  columns: stateContractColumns.map(c => c.key === 'jurisdiction' ? { ...c, facetOptions: jurisdictions } : c),
  columnsVisible: ['title', 'supplier', 'agency', 'jurisdiction', 'amount', 'value_basis', 'award_date', 'financial_year', 'end_date', 'contract_number'],
  source: { endpoint: STATE_CONTRACTS_ENDPOINT }, defaultSort: { key: 'award_date', dir: 'desc' },
  pageSize: 50, urlKey: 't',
  searchGuide: {hint:'Supplier, ABN or contract', nouns:['contract record','contract records']},
  primaryLink: recordLink,
  actions: [
    { icon: '→', label: 'Open contract record', href: recordLink },
    { icon: '↗', label: 'Open publisher source', href: row => typeof row.url === 'string' ? row.url : null },
  ],
  export: { filename: 'state-contracts.csv' },
  phone: { figure: ['amount'], meta: [{key:'financial_year', label:'FY'}, 'supplier', 'agency', 'jurisdiction', 'award_date', {key:'end_date', label:'End date'}, {key:'value_basis', omit:['Disclosed value']}] },
});

// Each record belongs to one jurisdiction. The table's jurisdiction facet counts
// all matches for the other filters, even when only one jurisdiction is shown.
export function stateContractLinks(codes, query, page) {
  const facet = page.facets?.jurisdiction;
  const counts = new Map(Array.isArray(facet) ? facet.map(f => [f.value, f.count]) : []);
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const { jurisdiction, ...rest } = query.filters || {};
  return ['', ...codes].map(code => {
    const filters = code ? { ...rest, jurisdiction: [code] } : rest;
    const matches = code ? counts.get(code) || 0 : total;
    const current = code ? jurisdiction?.length === 1 && jurisdiction[0] === code : !jurisdiction;
    const search = serializeQuery({ ...query, filters, page: 1 }, 't');
    return {
      code, href: STATE_CONTRACTS_PATH + (search ? '?' + search : ''),
      current, hidden: Boolean(code && !current && Array.isArray(facet) && !matches),
      count: Array.isArray(facet) ? matches.toLocaleString('en-AU') : '',
    };
  });
}

// Keep the search out of shared record URLs and cached HTML. Only restore
// a table query from this register in the current browser.
export function contractResultsHref(referrer, origin) {
  let previous;
  try { previous = new URL(referrer); } catch { return null; }
  if (previous.origin !== origin || previous.pathname !== STATE_CONTRACTS_PATH || previous.searchParams.has('record')) return null;
  const config = stateContractsTableConfig();
  const { query, rejected } = guardTableURL(config, previous);
  if (rejected) return null;
  for (const key of Object.keys(query.filters || {})) {
    if (!config.columns.some(c => c.key === key && c.facet)) delete query.filters[key];
  }
  if (query.sort && !config.columns.some(c => c.key === query.sort.key && c.sortable !== false)) delete query.sort;
  const search = serializeQuery(query, config.urlKey);
  return search ? STATE_CONTRACTS_PATH + '?' + search + '#contract-results' : null;
}

export function mountStateContracts(host) {
  const win = host.ownerDocument.defaultView;
  const links = [...host.parentElement.querySelectorAll('[data-contract-jurisdiction]')];
  const codes = links.map(link => link.dataset.contractJurisdiction).filter(Boolean);
  const config = stateContractsTableConfig(codes);
  // The shared table updates its URL and embedded page on search, filter and
  // history changes. Reuse that response without issuing a second count query.
  const sync = () => {
    const {query} = guardTableURL(config, win.location.href);
    const page = host.querySelector('[data-dt-page]');
    const busy = host.hasAttribute('aria-busy');
    const ready = !busy && page && !host.querySelector('[role="alert"]');
    const scopes = stateContractLinks(codes, query, ready ? JSON.parse(page.textContent) : {});
    const selected = scopes.find(scope => scope.current)?.code || '';
    for (const note of host.parentElement.querySelectorAll('[data-contract-coverage]')) {
      note.hidden = note.dataset.contractCoverage !== selected;
    }
    links.forEach((link, index) => {
      const scope = scopes[index];
      link.href = scope.href;
      link.setAttribute('aria-current', String(scope.current));
      // Keep the current counts in place while new results are loading.
      if (!busy) {
        link.hidden = scope.hidden;
        link.querySelector('span').textContent = scope.count;
      }
    });
  };
  const observer = new win.MutationObserver(sync);
  observer.observe(host, {childList:true, attributes:true, attributeFilter:['aria-busy']});
  const table = mountDataTable(host, config);
  return {destroy() { observer.disconnect(); table.destroy(); }};
}

if (typeof document !== 'undefined') {
  const host = document.querySelector('[data-state-contracts-table]');
  if (host) mountStateContracts(host);
  const back = document.querySelector('[data-contract-results]');
  if (back) {
    const href = contractResultsHref(document.referrer, document.location.origin);
    if (href) {
      back.href = href;
      back.hidden = false;
    }
  }
}
