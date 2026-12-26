import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseSearchRecord } from '../../scripts/build_search_catalog.mjs';

test('expense search cites the aggregate and includes net adjustments alongside the reported total', () => {
  const row = expenseSearchRecord({ total: 90, by_category: [['Office', 100]], net_adjustments: -10 });
  assert.equal(row.url, 'https://opax.com.au/expenses.json');
  assert.match(row.source, /OPAX aggregate/);
  assert.equal(row.snippet, '$90.00 reported expenditure. Net adjustments: -$10.00. Office: $100.00.');
  assert.equal(expenseSearchRecord({ total: -5, by_category: [], net_adjustments: -5 }).snippet,
    '-$5.00 reported expenditure. Net adjustments: -$5.00.');
  assert.doesNotMatch(expenseSearchRecord({ total: 40, by_category: [['Office', 40]] }).snippet, /adjustments/);
});
