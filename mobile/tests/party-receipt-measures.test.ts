import { decodeMoney } from '../src/api/catalog-decoders';
import { partyMoney } from '../src/api/party-page';
import { decodeMoneyGraph } from '../src/features/money/data';
import { receiptSectionWords } from '../src/features/money/records';

const legacy = {
  total: 1800,
  count: 4,
  firstYear: 2023,
  lastYear: 2023,
  byYear: { '2023': [1800, 4] },
};
const party = {
  ...legacy,
  kind: 'party',
  group: 'parties',
  industry: 'party',
  id: 'party:Labor',
  label: 'Labor',
  // Only the selected sources appear on the map. The whole party return is larger.
  by_type: { donation_received: 500 },
  by_type_year: { '2023-24': { donation_received: [500, 1] } },
  return_by_type: { donation_received: 500, other_receipt: 300 },
  return_by_type_year: {
    '2023-24': { donation_received: [500, 1] },
    '2024-25': { other_receipt: [300, 2] },
  },
};
const donor = {
  ...legacy,
  id: 'donor:example',
  label: 'Example',
  kind: 'donor',
  group: 'business',
  industry: 'Other',
};
const flow = {
  ...legacy,
  source: donor.id,
  target: party.id,
  by_type: { donation_received: 500, public_funding: 200 },
  by_type_year: {
    '2023-24': { donation_received: [500, 1], public_funding: [200, 1] },
  },
};
const graph = {
  meta: {
    generated: '2026-12-30',
    source: 'AEC',
    coverage: 'Annual reports',
    methodology: 'Fixture',
    exclusions: [],
    party_totals_note: 'Fixture',
  },
  nodes: [party, donor],
  edges: [flow],
};

test('party profile and map count the party’s own return once, including sources outside the map', () => {
  const page = partyMoney('Labor', decodeMoney(graph))!;
  const map = decodeMoneyGraph(graph);
  for (const node of [page.node, map.nodes[0]]) {
    expect(node).toMatchObject({
      total: 800,
      count: 3,
      firstYear: 2023,
      lastYear: 2024,
      typed: true,
      byYear: { '2023': [500, 1], '2024': [300, 2] },
    });
  }
  expect(receiptSectionWords('party', map, true).caveat).toMatch(
    /party.*return/i,
  );
  expect(party.total).toBe(1800);
});

test('source rankings and yearly rows exclude public funding, donor declarations and empty receipt edges', () => {
  const page = partyMoney(
    'Labor',
    decodeMoney({
      ...graph,
      nodes: [...graph.nodes, { ...donor, id: 'donor:empty' }],
      edges: [
        flow,
        { ...flow, source: 'donor:empty', by_type: {}, by_type_year: {} },
      ],
    }),
  )!;
  expect(page.donors.map((d) => d.amount)).toEqual([500]);
  expect(
    page.byYear.map((y) => [y.year, y.donors.map((d) => d.amount)]),
  ).toEqual([
    ['2024', []],
    ['2023', [500]],
  ]);
  expect(decodeMoneyGraph(graph).edges[0]).toMatchObject({
    total: 500,
    count: 1,
    byYear: { '2023': [500, 1] },
  });
});

test('a file without its own party return does not promote a subset to the party total', () => {
  const old = {
    ...graph,
    nodes: [
      { ...party, return_by_type: undefined, return_by_type_year: undefined },
      donor,
    ],
  };
  expect(partyMoney('Labor', decodeMoney(old))!.node.total).toBe(legacy.total);
  expect(decodeMoneyGraph(old).nodes[0]!.total).toBe(legacy.total);
});
