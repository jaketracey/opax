import {expenditureRecipient, qldExpenditureId, qldSource} from './grant-expenditure.js?v=c957980d88';
import {dataTableHTML, mountDataTable, pendingPage, serializeQuery} from './datatable.js?v=a72805bf43';

export const GRANTS_COVERAGE = 'This table covers selected recipients. Some funding histories are incomplete. Federal awards show commitments. Queensland reports yearly spending, including service agreements.';
const registers = [
  {label: 'GrantConnect', href: 'https://www.grants.gov.au/Ga/List'},
  {label: 'Queensland Government Investment Portal', href: qldSource},
];
export const GRANTS_SEARCH_KEYS = ['recipient', 'program', 'agency'];

// The recipient route accepts complete GrantConnect IDs, including amendments.
export const federalAwardId = value => typeof value === 'string' && /^GA\d+(?:-A\d+)?$/i.test(value) ? value.toUpperCase() : null;

/** @returns {import('./datatable.js?v=a72805bf43').DataTableConfig} */
export function grantsTableConfig(params = new URLSearchParams()) {
  const jur = ['federal', 'qld'].includes(params.get('jur')) ? params.get('jur') : '';
  const caption = jur === 'qld' ? 'Queensland spending' : jur === 'federal' ? 'Awards' : 'Funding records';
  const idHint = jur === 'qld' ? 'OPAX ID' : jur === 'federal' ? 'GA ID' : 'GA or OPAX ID';
  return {
    id: 'grants', caption, loadingLabel: 'Loading grants', pageType: 'grants', urlKey: 't',
    source: {endpoint: '/api/table/grants', params: jur ? {'f.jurisdiction': JSON.stringify([jur])} : {}},
    pageSize: 50, defaultSort: {key: 'amount', dir: 'desc'},
    searchGuide: {
      hint: `Recipient, ${idHint}, program or agency`,
      nouns: ['funding record','funding records'], label: 'Filter grants by government',
      params: jur ? {jur} : {},
      empty: {
        message: 'No results in this selection. The recipient may still have received funding. Clear the filters or check the original records.',
        links: jur === 'federal' ? [registers[0]] : jur === 'qld' ? [registers[1]] : registers,
      },
      links: query => [['','Both'], ['federal','Federal'], ['qld','Queensland']].map(([value, label]) => {
        const next = new URLSearchParams(serializeQuery({...query, page:1}, 't'));
        if (value) next.set('jur',value);
        return {label, current:jur === value, href:'/money/grants' + (next.size ? '?' + next : '')};
      }),
    },
    columns: [
      {key: 'recipient', label: 'Recipient', type: 'text', primary: true},
      {key: 'title', label: 'What it funded', type: 'text',
        href: row => /^https:\/\/www\.grants\.gov\.au\/Ga\/Show\/[\w-]+$/i.test(row.url) ? row.url : null},
      {key: 'program', label: 'Program', type: 'category', facet: 'multi'},
      {key: 'agency', label: 'Agency', type: 'category', facet: 'multi'},
      {key: 'jurisdiction', label: 'Funding', type: 'text', sortable: false,
        valueLabels: {federal:'Federal commitment', qld:'Queensland spending'}},
      {key: 'amount', label: 'Value', type: 'money', bar: true, facet: 'range'},
      {key: 'year', label: 'Financial year', type: 'year', format: 'financial-year'},
      {key: 'start_date', label: 'Agreement start', type: 'date'},
      {key: 'electorate', label: 'Electorate', type: 'category', facet: 'multi'},
    ],
    columnsVisible: ['recipient', 'title', 'agency', 'jurisdiction', 'amount', 'year', 'electorate'],
    primaryLink: row => {
      if (row.recipientAvailable !== 1 || !['federal', 'qld'].includes(row.jurisdiction) || !/^(?:abn|name):/.test(row.recipientId || '')) return null;
      const recipient = `/money/grants/${row.jurisdiction}/recipient/${encodeURIComponent(row.recipientId)}`;
      if (row.jurisdiction === 'qld') {
        const id = qldExpenditureId(row.id);
        return id && expenditureRecipient(row) ? recipient + '?expenditure=' + id : recipient;
      }
      const award = federalAwardId(row.id);
      return award ? recipient + '?award=' + award : recipient;
    },
    primaryLinkCaption: (row, link) => link.includes('?award=') ? `Award ${row.id}` : link.includes('?expenditure=') ? `OPAX ${row.id}` : '',
    phone: {figure: ['amount'], meta: ['jurisdiction', 'year', 'title', 'program', 'agency', {key: 'electorate', omit: ['Not recorded']}, {key: 'start_date', label: 'Starts'}]},
    export: {filename: 'grants.csv'},
  };
}

export function grantsTableHTML(page, params = new URLSearchParams(), requestURL, historical = false) {
  const config = grantsTableConfig(params);
  return `<div data-grants-table>
    <details class="ui-disclosure"><summary>Sources and CSV limits</summary>
      <div class="ui-disclosure-body">
        <p>Search and CSV exports cover the records listed in selected recipient profiles. A CSV includes up to 50,000 matching rows. Narrow the filters for smaller exports.</p>
        ${params.get('jur') === 'federal' ? '' : '<p>For Queensland organisations, search the OPAX row ID on the recipient link or in the CSV, such as qld-56971. Each row shows spending for one financial year. An agreement can span several years.</p>'}
        <p>For other records, check ${registers.map(r => `<a href="${r.href}">${r.label}</a>`).join(' or the ')}.</p>
        <p><a href="/stats#stats-sources-title">OPAX collection totals and dates</a>${historical ? ' · <a href="/register/sa-grants">South Australian historical grants</a>' : ''}</p>
      </div>
    </details>
    ${dataTableHTML(config, page, requestURL)}</div>`;
}

export async function mountGrantsTable(el, params = new URLSearchParams(), options = {}) {
  const config = grantsTableConfig(params), win = el.ownerDocument.defaultView;
  if (!el.ownerDocument.querySelector('link[data-grants-table-style]')) {
    const style = el.ownerDocument.createElement('link');
    style.rel = 'stylesheet'; style.href = '/grants-table.css?v=33606723c9'; style.dataset.grantsTableStyle = '';
    el.ownerDocument.head.append(style);
  }
  options.signal?.throwIfAborted();
  // Preserve the original URL until core hydration has validated all raw pairs.
  // Its initial request retains type, length and duplicate-key validation.
  // A cold load carries the Worker's first page for this address in #prerender: its rows show at
  // once (the table re-checks them). Used once, as the suppliers table does. Otherwise the page is
  // pending, not empty: the loader stands in the body until the first page answers.
  const prerendered = el.ownerDocument.querySelector('#prerender [data-grants-table]');
  let served = null;
  try { served = JSON.parse(prerendered?.querySelector('[data-dt-page]')?.textContent || 'null'); } catch { /* pending below */ }
  // On a cold load keep the server's availability check. On an in-app visit
  // the generated coverage directory lists the published SA archive.
  const historical = Boolean((prerendered || el.ownerDocument).querySelector('a[href="/register/sa-grants"]'));
  prerendered?.remove();
  const seed = served?.rows?.length ? served : pendingPage(config);
  // The title and GRANTS_COVERAGE sit in the Money head above (app.js).
  el.innerHTML = grantsTableHTML(seed, params, new URL(win.location.href), historical);
  const handle = mountDataTable(el.querySelector('[data-grants-table] [data-datatable]'), config);
  const destroy = () => handle.destroy();
  options.signal?.addEventListener('abort', destroy, {once: true});
  return {destroy() {options.signal?.removeEventListener('abort', destroy); destroy();}};
}
