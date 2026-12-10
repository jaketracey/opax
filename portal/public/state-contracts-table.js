import { mountDataTable } from './datatable.js?v=d86685a921';

export const STATE_CONTRACTS_PATH = '/money/state-contracts';
export const STATE_CONTRACTS_ENDPOINT = '/api/table/state-contracts';
const text = (key, label) => ({ key, label, type: 'text' });
const facet = (key, label) => ({ key, label, type: 'category', facet: 'multi' });

export const stateContractColumns = [
  { ...text('title', 'Contract'), primary: true },
  text('supplier', 'Supplier'),
  facet('agency', 'Agency'),
  facet('jurisdiction', 'Jurisdiction'),
  { key: 'amount', label: 'Disclosed value', type: 'money', facet: 'range' },
  { key: 'award_date', label: 'Award or execution date', type: 'date' },
  facet('financial_year', 'Financial year'),
  text('contract_number', 'Contract number'),
  text('value_basis', 'Value basis'),
  text('procurement_method', 'Procurement method'),
  text('supplier_abn', 'Published ABN'),
  text('description', 'Description'),
  { ...text('id', 'Record ID'), sortable: false },
  { ...text('url', 'Source'), sortable: false },
];

export const stateContractsTableConfig = () => ({
  id: 'state-contracts-table', caption: 'State and territory contract disclosures', pageType: 'state-contracts',
  columns: stateContractColumns,
  columnsVisible: ['title', 'supplier', 'agency', 'jurisdiction', 'amount', 'value_basis', 'award_date', 'contract_number'],
  source: { endpoint: STATE_CONTRACTS_ENDPOINT }, defaultSort: { key: 'award_date', dir: 'desc' },
  pageSize: 50, urlKey: 't',
  actions: [{ icon: '↗', label: 'Open publisher source', href: row => typeof row.url === 'string' ? row.url : null }],
  export: { filename: 'state-contracts.csv' },
  phone: { figure: ['amount'], meta: ['supplier', 'agency', 'jurisdiction', 'award_date'] },
});

if (typeof document !== 'undefined') {
  const host = document.querySelector('[data-state-contracts-table]');
  if (host) mountDataTable(host, stateContractsTableConfig());
}
