import {dataTableHTML, mountDataTable, pendingPage} from './datatable.js?v=a72805bf43';
import {publishedAbn} from './abn.js?v=1ad95f42ac';

export function suppliersTableConfig({donor, rows} = {}) {
  const scope = typeof donor === 'string' ? {params: {donor}} : {};
  return {
    id: 'suppliers-table', caption: 'Suppliers', pageType: 'suppliers',
    searchGuide: {
      hint: 'Name or ABN', nouns: ['supplier', 'suppliers'], ...scope,
      empty: {
        message: 'No matches in this selection. Try the supplier’s name or ABN, clear the filters or check the original notices.',
        links: [{label: 'Search AusTender', href: 'https://www.tenders.gov.au/'}],
      },
    },
    columns: [
      {key: 'name', label: 'Name', type: 'text', primary: true, basisKey: 'value_basis'},
      {key: 'total', label: 'Value', type: 'money', bar: true, facet: 'range'},
      {key: 'count', label: 'Contracts', type: 'count'},
      {key: 'agency_count', label: 'Agencies', type: 'count'},
      {key: 'jurisdiction', label: 'Jurisdiction', type: 'category', facet: 'multi'},
      {key: 'abn', label: 'ABN', type: 'text'},
    ],
    ...(rows ? {rows} : {source: {endpoint: '/api/table/suppliers', ...scope}}),
    columnsVisible: ['name', 'total', 'count', 'agency_count'],
    primaryLink: row => /^s-[a-f0-9]{20}$/.test(String(row.id)) ? '/subject/supplier/' + row.id : null,
    // Include the ABN in the link itself so identical names are distinct in a list of links.
    primaryLinkCaption: row => {
      const abn = publishedAbn(row.abn);
      return abn ? 'ABN ' + abn.text : 'No ABN recorded';
    },
    pageSize: 50, defaultSort: {key: 'total', dir: 'desc'}, urlKey: 't', export: {filename: 'suppliers.csv'},
    phone: {figure: ['total'], meta: [{key: 'count', unit: ['contract', 'contracts']}, {key: 'agency_count', unit: ['agency', 'agencies']}]},
  };
}

function directoryHTML(config, page, params) {
  const scope = params.has('donor')
    ? ' Results are limited to suppliers linked to this funding profile. <a href="/subject/supplier">Browse all suppliers</a>.'
    : '';
  return `<p class="ui-section-note">This list includes suppliers with at least one award in OPAX’s totals. Actual payments can differ.${scope}
    <a href="/money/state-contracts">State and territory contracts</a></p>
    ${dataTableHTML(config, page, '/subject/supplier?' + params)}`;
}

export function suppliersTableHTML(page, params = new URLSearchParams()) {
  const config = suppliersTableConfig({donor: params.get('donor') ?? undefined});
  return `<div data-suppliers-table>${directoryHTML(config, page, params)}<script type="application/json" data-suppliers-seed>${JSON.stringify({page}).replace(/</g, '\\u003c')}</script></div>`;
}

export async function mountSuppliersTable(el, {params, signal} = {}) {
  const node = el.ownerDocument.querySelector('#prerender [data-suppliers-seed]');
  const seed = node ? JSON.parse(node.textContent) : null;
  node?.closest('[data-suppliers-table]')?.remove();
  const state = new URLSearchParams(params || location.search);
  if (state.has('q')) {state.set('t.q', state.get('q')); state.delete('q');}
  history.replaceState(history.state, '', location.pathname + (state.size ? '?' + state : '') + location.hash);
  if (signal?.aborted) return {destroy() {}};
  const config = suppliersTableConfig({donor: state.get('donor') ?? undefined});
  el.innerHTML = directoryHTML(config, seed?.page || pendingPage(config), state);
  return mountDataTable(el.querySelector('[data-datatable]'), config);
}
