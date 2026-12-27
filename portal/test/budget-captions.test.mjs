import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clearedAggregates} from '../src/budget.ts';
import {aggregateConfig} from '../public/budget-table.js';
import {toCSV} from '../public/datatable.js';

test('legacy Final Budget Outcome captions omit other years from the source table field', () => {
  const hub = JSON.parse(readFileSync(new URL('../public/budget/data.json', import.meta.url), 'utf8'));
  const source = hub.aggregates.find(r => r.vintage === 'FBO');
  const caption = 'Table B.1: Australian Government general government sector receipts, payments, net Future Fund earnings and underlying cash balance(a) (continued)';
  const legacy = {...source, table_id: caption + ' Net Future Underlying $m of GDP 2010-11 302,024 21.2'};
  const other = {...legacy, table_id: 'Table 1: Notes (continued) for 2025–26'};
  const rows = clearedAggregates({...hub, aggregates: [legacy, other]});
  assert.deepEqual(rows, [{...source, table_id: caption}, other]);
  assert.match(legacy.table_id, /302,024/);
  assert.doesNotMatch(toCSV(rows, aggregateConfig), /302,024/);
});
