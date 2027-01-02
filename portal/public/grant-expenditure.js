import {isOrganisationRecipient} from './recipient-privacy.js';

// These are OPAX export keys, not the publisher's funding agreement numbers.
export const qldExpenditureId = value => typeof value === 'string' && /^qld-\d+$/i.test(value) ? value.toLowerCase() : null;
export const qldSource = 'https://www.data.qld.gov.au/dataset/b102c881-2c7f-484a-a8b6-b056fe318964';

export function expenditureRecipient(record) {
  return /^abn:\d{11}$/.test(record?.recipientId ?? record?.id) && isOrganisationRecipient(record);
}

// Resolve within this recipient's published history only. Never fall back to
// another row if a shortened history no longer includes a shared reference.
export function selectedExpenditure(jurisdiction, params, recipient) {
  if (jurisdiction !== 'qld' || params.has('award') || params.getAll('expenditure').length !== 1 || !expenditureRecipient(recipient)) return undefined;
  const id = qldExpenditureId(params.get('expenditure'));
  return id ? recipient.grants?.find(row => row.id === id && Number.isFinite(row.v)) : undefined;
}

export function agreementStart(row) {
  if (!row.s) return 'Not recorded';
  const firstYear = /^(\d{4})-\d\d$/.exec(row.fy)?.[1];
  if (firstYear && row.s > String(Number(firstYear) + 1) + '-06-30') return row.s + ' (after the spending year)';
  return row.s;
}
