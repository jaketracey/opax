import {actInvoicesColumns,ACT_INVOICES_SEARCH,ACT_INVOICES_FILTERS} from '../public/act-invoices-table.js';
import {stateContractColumns} from '../public/state-contracts-table.js';
// Server dataset columns. The shared DataTable contract stays unchanged.
const text = (key, label = key) => ({key, label, type: 'text'});
const category = (key, label = key) => ({key, label, type: 'category', facet: 'multi'});
const number = (key, type = 'count', label = key) => ({key, label, type, facet: 'range'});
const date = (key, label = key) => ({key, label, type: 'date'});
const jurisdiction = category('jurisdiction');
const valueBasis = {...text('value_basis', 'Value basis'), computed:true, sortable:false};
const money = [text('id'), text('from'), text('to'), category('type'), jurisdiction, category('industry'), number('amount', 'money', 'Value'), number('count', 'count', 'Records'), number('firstYear', 'year', 'First year'), number('lastYear', 'year', 'Last year'), ...['return_reference','from_href','to_href'].map(key=>({...text(key,key==='return_reference'?'Return reference':key),computed:true,sortable:false}))];
export const TABLE_DATASETS = {
  'act-invoices': {columns:actInvoicesColumns,searchKeys:ACT_INVOICES_SEARCH,filterKeys:ACT_INVOICES_FILTERS,indexKeys:[...ACT_INVOICES_FILTERS,'payment_day'],defaultSort:{key:'payment_day',dir:'desc'}},
  'state-contracts': {columns:stateContractColumns, searchKeys:['title','supplier','agency','contract_number','description','supplier_abn','unspsc'],
    indexKeys:['jurisdiction','agency','financial_year','award_date','amount'], defaultSort:{key:'award_date',dir:'desc'}},
  'money-connections': {columns: money, defaultSort: {key: 'amount', dir: 'desc'}},
  contracts: {columns: [text('id'), text('title'), text('supplier'), text('supplier_id'), category('agency'), category('procurement_method', 'Method'), jurisdiction, number('amount', 'money', 'Value'), date('start_date', 'Start'), date('end_date', 'End'), text('description'), text('url', 'Source'), valueBasis], defaultSort: {key: 'amount', dir: 'desc'}},
  suppliers: {columns: [text('id'), text('name'), text('abn', 'Registration'), jurisdiction, number('total', 'money', 'Value'), number('count', 'count', 'Contracts'), number('agency_count', 'count', 'Agencies'), number('first_year', 'year', 'First year'), number('last_year', 'year', 'Last year'), valueBasis], defaultSort: {key: 'total', dir: 'desc'}},
  grants: {columns: [text('id'), text('title'), text('recipient'), category('agency'), category('program'), category('category'), jurisdiction, number('amount', 'money', 'Value'), number('year', 'year'), date('start_date', 'Start'), text('description'), text('url', 'Source'), category('electorate'), text('recipientId'), text('recipientKind'), text('recipientABNType'), {key: 'recipientAvailable', label: 'Profile available', type: 'count'}, {key: 'recipientCount', label: 'Unnamed recipients', type: 'count'}], searchKeys: ['recipient', 'program', 'agency'], defaultSort: {key: 'amount', dir: 'desc'}},
  divisions: {columns: [text('id'), text('title','Title'), date('date','Date'), category('chamber','Chamber'), category('outcome','Outcome'), number('ayes','count','Ayes'), number('noes','count','Noes'), text('href'), category('bill'), category('sitting'), text('name'), text('question'), jurisdiction, category('house'), category('result'), number('member_count', 'count', 'Members'), text('url', 'Source')], defaultSort: {key: 'date', dir: 'desc'}},
  votes: {columns: [text('id'), text('title','Bill or division'), date('date','Date'), category('vote','Vote'), category('party_position','Party position'), text('href'), category('person'), text('name'), category('party'), jurisdiction, category('house'), number('ayes'), number('noes'), number('divisions_total', 'count', 'Divisions'), number('first_year', 'year', 'First year'), number('last_year', 'year', 'Last year')], defaultSort: {key: 'date', dir: 'desc'}},
  instruments: {columns: [text('id','Register id'), text('title','Title'), category('portfolios','Portfolio'), category('type','Type'), category('status','Status'), date('commenced','Commenced'), number('year', 'year','Registration year'), date('registered','Registered')], defaultSort: {key: 'title', dir: 'asc'}},
  'audit-reports': {columns: [text('id'), text('title'), text('report_label', 'Report'), category('sectors'), category('entities'), jurisdiction, number('number'), number('year', 'year'), date('tabled_date', 'Tabled'), text('canonical_url', 'Source')], defaultSort: {key: 'tabled_date', dir: 'desc'}},
  interests: {columns: [text('id'), text('name'), category('category'), category('holder'), jurisdiction, category('chamber'), text('description'), date('date'), number('year', 'year'), text('url', 'Source')], defaultSort: {key: 'name', dir: 'asc'}},
  'party-money': {columns: money.map(c=>c.key==='amount' ? {...c,label:'Received (AUD)'} : c.key==='count' ? {...c,label:'Receipts'} : c), defaultSort: {key: 'amount', dir: 'desc'}},
};

export const tableText = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
export const tableTerms = value => tableText(value).match(/[\p{L}\p{N}]+/gu) || [];
export function tableBucket(term) {
  let hash = 2166136261;
  for (const ch of term) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  return (hash >>> 0) % 16;
}
export function compareTableValues(a, b) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return tableText(Array.isArray(a) ? a.join('; ') : a).localeCompare(tableText(Array.isArray(b) ? b.join('; ') : b), 'en');
}
