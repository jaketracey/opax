import { router } from 'expo-router';
import { act } from 'react';
import { Text as NativeText } from 'react-native';
import TestRenderer from 'react-test-renderer';
import { LinkRow, SegmentedControl } from '../src/design/primitives';
import Matrix from '../src/features/explore/Matrix';
import Tide from '../src/features/explore/Tide';
import { ReadState } from '../src/features/reports/parts';
import { topicRoute } from '../src/navigation/routes/search';

let mockData: unknown;
let mockParams: { view?: string } = {};
const tideFixture = {
  decades: [
    {
      slug: '1990s',
      label: '1993–99',
      from: 1993,
      to: 1999,
      total: 500,
      labelled: 200,
      coverage: 0.4,
    },
    {
      slug: '2000s',
      label: '2000s',
      from: 2000,
      to: 2009,
      total: 500,
      labelled: 300,
      coverage: 0.6,
    },
  ],
  topics: {
    housing: [
      { decade: '1990s', count: 10, share: 0.05 },
      { decade: '2000s', count: 45, share: 0.15 },
    ],
  },
};
jest.mock('../src/api/useRead', () => ({
  useRead: () => ({
    record: { data: mockData, stale: false, savedAt: 1, asOf: null },
    error: null,
    retry: jest.fn(),
  }),
}));
jest.mock('../src/api/runtime', () => ({ reports: { matrix: jest.fn() } }));
jest.mock('../src/features/explore/runtime', () => ({
  explore: { tide: jest.fn() },
}));
jest.mock('../src/features/explore/parts', () => ({
  ExploreChrome: () => null,
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useSegments: () => [],
  useLocalSearchParams: () => mockParams,
  Link: Object.assign(({ children }: { children: unknown }) => children, {
    Trigger: ({ children }: { children: unknown }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
}));

test('the matrix displays the recorded Other share', () => {
  mockData = {
    labelled: 4,
    parties: ['Labor', 'Other'],
    totals: { housing: 4 },
    cells: { housing: { Labor: 3, Other: 1 } },
  };
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(<Matrix />);
  });
  const lines = view.root.findAllByType(NativeText).map((node) =>
    [node.props.children]
      .flat(Infinity)
      .filter((value) => typeof value === 'string')
      .join(''),
  );
  expect(lines).toContain('Other: 25%');
});

test('the tide topic total keeps the selected parliament scope', () => {
  mockData = tideFixture;
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(<Tide />);
  });
  const total = () => view.root.findAllByType(LinkRow)[0]!;
  act(() => total().props.onPress());
  const slug = jest.mocked(router.push).mock.calls.at(-1)![0] as ReturnType<
    typeof topicRoute
  >;
  expect(slug.params).toMatchObject({ state: 'federal' });
  act(() =>
    view.root.findAllByType(SegmentedControl)[0]!.props.onChange('all'),
  );
  act(() => total().props.onPress());
  const all = jest.mocked(router.push).mock.calls.at(-1)![0] as ReturnType<
    typeof topicRoute
  >;
  expect(all.params.state).toBeUndefined();
});

test('the tide identifies the parliaments at the selector and in the source sheet', () => {
  mockData = tideFixture;
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(<Tide />);
  });
  act(() =>
    view.root.findAllByType(SegmentedControl)[0]!.props.onChange('all'),
  );
  const note = view.root.findByType(ReadState).props.sheet(mockData).notes[0];
  expect(note).not.toContain('federal parliament');
  expect(note).toContain('New South Wales');
  expect(note).toContain('ACT Legislative Assembly');
  const visible = view.root
    .findAllByType(NativeText)
    .map((node) => node.props.children)
    .join(' ');
  expect(visible).toContain('ACT Legislative Assembly');
  expect(visible).toContain('Coverage varies by year');
});

test('the legacy table view shows counts and opens the scoped decade', () => {
  mockParams = { view: 'table' };
  mockData = tideFixture;
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(<Tide />);
  });
  mockParams = {};
  const period = () =>
    view.root
      .findAllByType(LinkRow)
      .find((row) => row.props.testID === 'tide-housing-1990s');
  expect(period()?.props.detail).toContain('10 speeches');
  expect(view.root.findAllByType(LinkRow)[0]?.props.title).toContain(
    '10.0 percentage points',
  );
  act(() => period()!.props.onPress());
  expect(jest.mocked(router.push).mock.calls.at(-1)?.[0]).toMatchObject({
    params: { slug: 'housing', from: '1993', to: '1999', state: 'federal' },
  });
  const segments = view.root.findAllByType(SegmentedControl);
  act(() =>
    segments
      .find((s) => s.props.testID === 'tide-view')!
      .props.onChange('bars'),
  );
  expect(period()).toBeUndefined();
  act(() => view.unmount());
});
