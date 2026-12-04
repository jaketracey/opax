// An answer's sources grouped by the kind of record, with counts. Every
// record here is invented.
import { act, create } from 'react-test-renderer';
import { View } from 'react-native';
import { Text, textContent } from '../src/design/text';
import { decodeAnswer, type Source } from '../src/features/ask/model';
import {
  groupedOrder,
  sourceType,
  sourceTypeGroups,
} from '../src/features/ask/source-groups';
import { SourceTypeGroups } from '../src/features/ask/SourceGroups';

const source = (resource: string, over: Partial<Source> = {}): Source => ({
  resource,
  title: `Invented record ${resource}`,
  slug: '',
  href: '',
  snippet: '',
  cited: true,
  answerRanges: [],
  ...over,
});

test.each([
  [{ slug: 'speech-123', href: '/doc/speech-123' }, 'hansard'],
  [{ speaker: 'Sam Placeholder' }, 'hansard'],
  [{ source: 'Senate Hansard' }, 'hansard'],
  [{ href: '/estimates/2026/finance' }, 'committees'],
  [{ source: 'Senate committee hearing' }, 'committees'],
  [{ slug: 'division-2026-08-17-3' }, 'votes'],
  [{ kind: 'division', href: '/subject/person/sam-placeholder' }, 'votes'],
  [{ href: '/bill/au-federal-r7534', slug: 'bill-au-federal-r7534' }, 'bills'],
  [{ kind: 'bill' }, 'bills'],
  [{ slug: 'legal-42' }, 'legislation'],
  [{ href: '/annual-reports/remuneration-2025' }, 'annual-reports'],
  [{ href: '/agency-reports/facts-treasury' }, 'annual-reports'],
  [{ href: 'https://opax.com.au/annual-reports/index' }, 'annual-reports'],
  [{ kind: 'receipt', href: '/subject/party/example' }, 'money'],
  [{ href: '/money/receipts?party=example' }, 'money'],
  [{ source: 'AEC annual return' }, 'money'],
  [{ kind: 'contract' }, 'contracts'],
  [{ href: '/money/contracts/cn123' }, 'contracts'],
  [{ kind: 'grant' }, 'grants'],
  [{ href: '/grants/ga123' }, 'grants'],
  [{ slug: 'grantconnect-award-ga123' }, 'grants'],
  [{ href: '/interests/index' }, 'interests'],
  [{ href: '/declared' }, 'interests'],
  [{ href: '/pay' }, 'pay'],
  [{ href: '/expenses' }, 'pay'],
  [{ source: 'Remuneration Tribunal determination' }, 'pay'],
  [{ href: '/integrity-reports/reports-2026' }, 'integrity'],
  [{ href: '/audit/2026-27-no-4' }, 'integrity'],
  [{ href: '/royal-commissions/index' }, 'royal-commissions'],
  [{ slug: 'press-pmt-2026-08-17-a' }, 'press'],
  [{ slug: 'news-9' }, 'news'],
  [{ href: '/subject/person/sam-placeholder' }, 'people'],
  [{ href: '/subject/electorate/example' }, 'electorates'],
  [{ kind: 'record', href: '/somewhere/new' }, 'other'],
  // Only OPAX's own paths are read: an outside link says nothing.
  [
    {
      href: 'https://example.org/grants/1',
      url: 'https://example.org/grants/1',
    },
    'other',
  ],
  [{}, 'other'],
] as [Partial<Source>, string][])('%j is %s', (over, type) => {
  expect(sourceType(source('r', over))).toBe(type);
});

const mixed = [
  source('a', { slug: 'speech-1' }),
  source('b', { kind: 'record', href: '/somewhere/new' }),
  source('c', { href: '/annual-reports/index' }),
  source('d', { slug: 'speech-2' }),
  source('e', { kind: 'contract' }),
  source('f', { href: '/agency-reports/facts-treasury' }),
];

test('groups come in first-citation order, keep each numeral and put other records last', () => {
  const groups = sourceTypeGroups(mixed);
  expect(groups.map((g) => g.header)).toEqual([
    'Hansard (2)',
    'Annual reports (2)',
    'Contracts (1)',
    'Other records (1)',
  ]);
  expect(groups.map((g) => g.items.map((i) => i.n))).toEqual([
    [1, 4],
    [3, 6],
    [5],
    [2],
  ]);
  expect(groupedOrder(mixed).map((s) => s.resource)).toEqual([
    'a',
    'd',
    'c',
    'f',
    'e',
    'b',
  ]);
  expect(sourceTypeGroups([])).toEqual([]);
  // One kind of record is one group, whatever it is.
  expect(
    sourceTypeGroups([source('x'), source('y')]).map((g) => g.header),
  ).toEqual(['Other records (2)']);
});

test('every source row is drawn once under its type header', () => {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <SourceTypeGroups
        sources={mixed}
        testID="types"
        row={(s, n) => <View key={s.resource} testID={`row-${n}`} />}
      />,
    );
  });
  const headers = tree.root
    .findAll((n) => n.type === Text && n.props.accessibilityRole === 'header')
    .map((n) => textContent(n.props.children));
  expect(headers).toEqual([
    'Hansard (2)',
    'Annual reports (2)',
    'Contracts (1)',
    'Other records (1)',
  ]);
  const rows = tree.root
    .findAll(
      (n) =>
        typeof n.type === 'string' && /^row-\d$/.test(n.props.testID ?? ''),
    )
    .map((n) => n.props.testID);
  expect(rows).toEqual(['row-1', 'row-4', 'row-3', 'row-6', 'row-5', 'row-2']);
});

test('one kind of record draws its rows with no type header', () => {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <SourceTypeGroups
        sources={[mixed[0]!, mixed[3]!]}
        testID="types"
        row={(s, n) => <View key={s.resource} testID={`row-${n}`} />}
      />,
    );
  });
  expect(
    tree.root.findAll(
      (n) => n.type === Text && n.props.accessibilityRole === 'header',
    ),
  ).toEqual([]);
  expect(
    tree.root
      .findAll(
        (n) =>
          typeof n.type === 'string' && /^row-\d$/.test(n.props.testID ?? ''),
      )
      .map((n) => n.props.testID),
  ).toEqual(['row-1', 'row-2']);
});

test('the Worker’s kind is optional: kept when plain, absent from an older answer', () => {
  const decoded = decodeAnswer({
    answer: 'An invented answer.',
    citations: {},
    sources: [
      { resource: 'fact-1', title: 'Invented contract', kind: 'contract' },
      { resource: 'fact-2', title: 'Invented record', kind: 'Not A Kind!' },
      { resource: 'fact-3', title: 'Invented record', kind: 7 },
      { resource: 'fact-4', title: 'Invented record' },
    ],
  });
  expect(decoded.sources.map((s) => s.kind)).toEqual([
    'contract',
    undefined,
    undefined,
    undefined,
  ]);
});
