// Largest sources by year: a failed receipts read or an unknown party is
// not "No sources disclosed".
import { act, type ReactNode } from 'react';
import { SectionList } from 'react-native';
import { FixedPage } from '../src/design/layout';
import TestRenderer from 'react-test-renderer';
import { catalogs } from '../src/api/runtime';
import { ContentUnavailable } from '../src/design/states';
import PartySources from '../src/features/people/PartySources';

jest.mock('expo-router', () => ({
  Link: Object.assign(({ children }: { children: ReactNode }) => children, {
    Trigger: ({ children }: { children: ReactNode }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
  useLocalSearchParams: () => ({ name: 'Fixture Party' }),
  useIsPreview: () => false,
  router: { push: jest.fn() },
}));
jest.mock('../src/api/runtime', () => ({ catalogs: { partyPage: jest.fn() } }));

const page = (data: unknown) =>
  ({ data, stale: false, savedAt: 1, asOf: null }) as never;
const receipts = (status: string) => ({
  label: 'Fixture Party',
  receipts: { status, data: null, sources: [], asAt: null },
});

async function mount() {
  let view!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    view = TestRenderer.create(<PartySources />);
  });
  return view;
}
const state = (view: TestRenderer.ReactTestRenderer) =>
  view.root.findByType(ContentUnavailable).props;

test('a failed receipts read offers Try again rather than an empty record', async () => {
  jest
    .mocked(catalogs.partyPage)
    .mockResolvedValueOnce(page(receipts('error')))
    .mockResolvedValueOnce(page(receipts('ready')));
  const view = await mount();
  expect(state(view).title).toBe('Couldn’t load largest sources');
  await act(async () => state(view).action.onPress());
  expect(catalogs.partyPage).toHaveBeenCalledTimes(2);
  expect(state(view).title).toBe('No sources disclosed');
  await act(async () => view.unmount());
});

test('a failed page read draws its message in a page that clears a clear bar', async () => {
  jest.mocked(catalogs.partyPage).mockRejectedValueOnce(new Error('down'));
  const view = await mount();
  expect(state(view).title).toBe('Couldn’t load largest sources');
  // Beside a vertical bar the list runs under a clear bar (FixedPage).
  expect(view.root.findByType(FixedPage).props.testID).toBe(
    'party-sources-screen',
  );
  await act(async () => view.unmount());
});

test('an unknown party says so rather than claiming no sources', async () => {
  jest.mocked(catalogs.partyPage).mockResolvedValueOnce(page(null));
  const view = await mount();
  expect(state(view).title).toBe('This party isn’t in OPAX’s records yet');
  await act(async () => view.unmount());
});

function typedParty(n: number) {
  const donors = Array.from({ length: n }, (_, i) => ({
    id: `donor:${i}`,
    name: `Source ${i}`,
    amount: 100 - i,
  }));
  return page({
    ...receipts('ready'),
    receipts: {
      ...receipts('ready').receipts,
      data: { node: { typed: true }, byYear: [{ year: '2023', donors }] },
    },
  });
}

test('sources name the financial year and show the map scope and eight-row limit', async () => {
  jest.mocked(catalogs.partyPage).mockResolvedValueOnce(typedParty(9));
  const view = await mount();
  try {
    const { sections } = view.root.findByType(SectionList).props;
    expect(sections[0].title).toBe('2023–24');
    expect(sections[0].data).toHaveLength(8);
    expect(
      view.root.findAllByProps({ testID: 'party-sources-scope' }).length,
    ).toBeGreaterThan(0);
  } finally {
    await act(async () => view.unmount());
  }
});

test('a party with receipts can have no sources on the map', async () => {
  jest.mocked(catalogs.partyPage).mockResolvedValueOnce(typedParty(0));
  const view = await mount();
  expect(state(view).title).toBe('No listed sources on the map');
  expect(state(view).body).toMatch(/Only sources on the money map/);
  await act(async () => view.unmount());
});
