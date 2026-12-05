// Exact remuneration row decoder shared by ios-1.1.3-b57 and ios-1.1.4-b73.
// Source: mobile/src/api/report-decoders.ts, git blob 1ac43f00fd92588d74faa901e3114698e2f414c0.
// https://github.com/jaketracey/opax/blob/ios-1.1.4-b73/mobile/src/api/report-decoders.ts
// The declarations are unchanged; only the import and final export are adapted.
// Primitive helpers come from the existing frozen released validation fixture.
import { array, count, dict, matching, nonempty, nullable, number, object, text,
  type Decoder } from './ios-1.1.3/validation';

export type PublishedValue =
  | string
  | number
  | boolean
  | null
  | PublishedValue[]
  | { [key: string]: PublishedValue };
const published: Decoder<PublishedValue> = (value) => {
  if (value === null || typeof value === 'boolean' || typeof value === 'string')
    return value;
  if (typeof value === 'number') return number(value);
  if (Array.isArray(value)) return array(published)(value);
  return dict(published)(value);
};
const fields = dict(published);

const tableRow: Decoder<Record<string, PublishedValue>> = (value) => {
  const row = fields(value);
  nonempty(row.record_id);
  nonempty(row.table_id);
  matching(
    /^(kmp|kmp_total|kmp_other|senior_executive_band|highly_paid_band|consultancy|non_consultancy)$/,
  )(row.kind);
  if (row.source_row != null) count(row.source_row);
  if (row.order != null) count(row.order);
  if (row.source_column != null) count(row.source_column);
  for (const key of [
    'base_salary',
    'bonuses',
    'other_benefits',
    'superannuation',
    'long_service_leave',
    'other_long_term',
    'termination',
    'total',
    'expenditure_thousands',
    'expenditure_dollars',
  ])
    if (Object.hasOwn(row, key)) nullable(number)(row[key]);
  if (Object.hasOwn(row, 'count')) count(row.count);
  if (Object.hasOwn(row, 'averages')) {
    for (const [key, value] of Object.entries(object(row.averages))) {
      if (key === 'as_published') dict(text)(value);
      else nullable(number)(value);
    }
  }
  if (Object.hasOwn(row, 'as_published')) dict(text)(row.as_published);
  if (Object.hasOwn(row, 'checks')) array(nonempty)(row.checks);
  for (const key of [
    'name',
    'position',
    'band',
    'organisation',
    'abn',
    'name_as_published',
    'organisation_as_published',
    'unit_as_published',
    'expenditure_as_published',
  ])
    if (Object.hasOwn(row, key)) nullable(text)(row[key]);
  return row;
};

export { tableRow as decodeRemunerationRow };
