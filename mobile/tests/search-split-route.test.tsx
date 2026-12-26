import { router } from 'expo-router';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { catalogs } from '../src/api/runtime';
import Search from '../src/features/Search';
import { ResultsView } from '../src/features/search/ResultsView';
import { RecordDetail } from '../src/features/split/RecordDetail';
import { requestSearchTabReset } from '../src/features/search/tab-reset';
import { bills } from './pinned';
import { withNavigationOptions } from './navigation-options';

let mockParams: Record<string, string>;
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  useSegments: () => [],
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(effect, [effect]),
  router: { push: jest.fn(), setParams: jest.fn() },
  Link: Object.assign(({ children }: { children: unknown }) => children, {
    Trigger: ({ children }: { children: unknown }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
}));
jest.mock('../src/design/adaptive', () => ({
  ...jest.requireActual('../src/design/adaptive'),
  useAdaptiveDevice: () => true,
  useLayout: () => ({
    rule: 'pad',
    size: 'regular',
    regular: true,
    split: true,
    width: 1024,
    height: 1366,
    window: { width: 1024, height: 1366 },
  }),
}));
jest.mock('../src/api/runtime', () => ({
  catalogs: { suggestionSourcesOnFocus: jest.fn() },
  recordSearch: { search: jest.fn(() => new Promise(() => {})) },
}));
jest.mock('../src/features/split/RecordDetail', () => ({
  RecordDetail: () => null,
  RecordShare: () => null,
}));

const levy = 'au-federal-r7534';
const first = 'au-federal-r5373';
const link = { q: 'gambling', open: 'bill:' + levy };
let tree: TestRenderer.ReactTestRenderer;
let submit: (event: { nativeEvent: { text: string } }) => void;
const page = () =>
  withNavigationOptions(<Search />, (options) => {
    if (options.headerSearchBarOptions)
      submit = (
        options.headerSearchBarOptions as { onSearchButtonPress: typeof submit }
      ).onSearchButtonPress;
  });
const detail = () => tree.root.findByType(RecordDetail).props.entry.key;
const rows = (key: string) =>
  tree.root.findAllByProps({ testID: 'search-result-bill-' + key });

async function mount(params: Record<string, string>) {
  mockParams = params;
  const source = { stale: false, savedAt: 1, asAt: null, sources: [] };
  jest.mocked(catalogs.suggestionSourcesOnFocus).mockResolvedValue({
    bills,
    roster: { people: [] },
    provenance: { people: source, electorates: source, bills: source },
  } as never);
  await act(async () => {
    tree = TestRenderer.create(page());
  });
}

afterEach(() => act(() => tree.unmount()));

test('journey 53 restores the linked bill outside All’s short list, then accepts a row tap', async () => {
  await mount(link);
  expect(rows(levy)).toHaveLength(0);
  expect(detail()).toBe(levy);
  await act(async () =>
    rows(first)
      .find((row) => row.props.select)!
      .props.select(),
  );
  expect(detail()).toBe(first);
});

test('a new link for the same words changes the pane and a typed search drops the link', async () => {
  await mount({ q: link.q, open: 'unknown:ignored' });
  expect(detail()).toBe(first);
  mockParams = link;
  await act(async () => tree.update(page()));
  expect(detail()).toBe(levy);
  await act(async () => submit({ nativeEvent: { text: 'gambling harm' } }));
  expect(detail()).toBe(first);
});

test.each([
  'bill:bogus',
  'text:bad',
  'doc:bad',
  'electorate:bad',
  'person:bad slug',
  'party:   ',
])('an invalid link %s falls back to the first result', async (open) => {
  await mount({ q: link.q, open });
  expect(detail()).toBe(first);
});

test.each([
  'person:person_0123456789abcdef01234567',
  'person:mary-aldred',
  'party:Labor: NSW',
  'doc:speech-123',
  'text:au-federal-r7534',
  'text:au-federal-draft-example',
  'electorate:el_0123456789abcdef01234567',
])('a supported link %s keeps its key', async (open) => {
  await mount({ q: link.q, open });
  expect(detail()).toBe(open.slice(open.indexOf(':') + 1));
});

test('resetting Search clears the linked pane', async () => {
  await mount(link);
  expect(detail()).toBe(levy);
  await act(async () => requestSearchTabReset());
  expect(tree.root.findAllByType(RecordDetail)).toHaveLength(0);
  expect(router.setParams).toHaveBeenCalledWith({
    q: undefined,
    open: undefined,
  });
});

test('choosing a new scope starts at its first result', async () => {
  await mount(link);
  expect(detail()).toBe(levy);
  await act(async () =>
    tree.root.findByType(ResultsView).props.onScope('bills'),
  );
  expect(rows(levy).length).toBeGreaterThan(0);
  expect(detail()).toBe(first);
});
