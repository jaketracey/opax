import { openOnWeb, openSource, webPageUrl } from '../src/navigation/external';
import { formatDate } from '../src/design/format';
import { SourceAffordance } from '../src/design/source';
import { withNavigationOptions } from './navigation-options';
import { act, type ReactElement } from 'react';
import TestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { catalogs as runtime } from '../src/api/runtime';
import * as c from '../src/api/catalogs';
import { ApiError } from '../src/api/errors';
import { index, manifest, people, roster, slugs, pinned } from './pinned';
import Electorate, {
  ElectorateScreen,
  identityLine,
} from '../src/features/Electorate';
import { router } from 'expo-router';
import { ContentUnavailable, SkeletonCrossfade } from '../src/design/states';
import { PartyLabel, PersonRow } from '../src/design/people';
import { Heading, Text } from '../src/design/text';
import { Screen, SectionHeader } from '../src/design/layout';
import { Platform, StyleSheet, View } from 'react-native';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { AUTHORISATION_LINE } from '../src/design/authorisation';
import Members, { membersTitle } from '../src/features/your-mp/Members';
import Election from '../src/features/your-mp/Election';
import { chooseElectorateDate } from '../src/features/directories/ElectorateDateSheet';
import {
  DatedMembers,
  ElectorateHistory,
  rosterName,
  termSpan,
} from '../src/features/directories/ElectorateHistory';
import { CachedPortrait } from '../src/features/CachedPortrait';
import { personRoute } from '../src/navigation/routes';
import { grantsRoute } from '../src/navigation/routes/public-money';
import { LinkRow } from '../src/design/rows';
import { RecordNameLink } from '../src/design/record';
import {
  buttonCapsule,
  controlHeight,
  minimumTarget,
  textStyles,
} from '../src/design/tokens';
import {
  RepresentativeRows,
  sinceLine,
} from '../src/features/your-mp/RepresentativeRows';
import { loadChoice } from '../src/features/your-mp/choice-store';
import { resetSeatForTests } from '../src/features/your-mp/useSeat';
import { menuTitle, plainMenuTitle } from '../src/design/menu-title';

jest.mock('../src/api/runtime', () => ({
  portraits: { get: jest.fn(async () => null) },
  catalogs: { directory: jest.fn(), electorateFor: jest.fn() },
}));
jest.mock('../src/features/your-mp/choice-store', () => ({
  loadChoice: jest.fn(async () => null),
  saveChoice: jest.fn(),
  subscribeChoice: jest.fn(() => () => undefined),
}));
const mockFollow = { follows: [] as unknown[], states: new Map() };
jest.mock('../src/features/follows/useFollowStates', () => ({
  useFollowStates: () => mockFollow,
}));
jest.mock('../src/features/follows/AddedSinceGroup', () => ({
  AddedSinceGroup: (props: { testID: string }) => {
    const { View } = jest.requireActual('react-native');
    return <View testID={props.testID} />;
  },
}));
jest.mock('../src/navigation/external', () => ({
  ...jest.requireActual('../src/navigation/external'),
  openOnWeb: jest.fn(),
  openSource: jest.fn(),
}));
const mockOpenAsk = jest.fn();
jest.mock('../src/features/ask/open', () => ({
  useOpenAsk: () => mockOpenAsk,
}));
const mockParams: Record<string, string | undefined> = {};
const mockOptions: Record<string, unknown>[] = [];
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  Link: Object.assign(
    ({ children, ...props }: { children: unknown }) =>
      jest
        .requireActual('react')
        .createElement(
          jest.requireActual('react-native').Pressable,
          props,
          children,
        ),
    {
      Trigger: ({ children }: { children: unknown }) => children,
      Preview: () => null,
      Menu: () => null,
      MenuAction: () => null,
    },
  ),
  useSegments: () => [],
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn(), back: jest.fn(), navigate: jest.fn() },
  Stack: {
    Screen: ({ options }: { options: Record<string, unknown> }) => {
      mockOptions.push(options);
      return null;
    },
  },
}));

const result = <T,>(data: T) => ({
  data,
  stale: false,
  savedAt: 1,
  asOf: null,
});
const directory = {
  manifest: result(manifest),
  people: result(people),
  roster: result(roster),
  slugs: result(slugs),
  electorates: result(index),
};
const mock = runtime as jest.Mocked<typeof runtime>;
const seat = (name: string, jurisdiction = 'federal') =>
  index.electorates.find(
    (s) => s.name === name && s.jurisdiction === jurisdiction,
  )!;
function load(name: string, jurisdiction?: string) {
  const s = seat(name, jurisdiction);
  mock.electorateFor.mockResolvedValue(
    result(c.electorateFor(c.decodeElectorate(pinned(s.detail_url)))),
  );
  mockParams.id = s.electorate_id;
}
async function render(element: ReactElement) {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(
      withNavigationOptions(element, (options) => {
        mockOptions.push(options);
      }),
    );
  });
  return r;
}
const text = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => n.type === 'Text')
    .flatMap((n) => n.props.children)
    .filter((v) => typeof v === 'string')
    .join(' ')
    .replace(/\s+/g, ' ');
const unavailable = (r: TestRenderer.ReactTestRenderer, id: string) =>
  r.root.findAll((n) => n.props.testID === id && !!n.props.title)[0]?.props
    .title as string | undefined;
const has = (r: TestRenderer.ReactTestRenderer, id: string) =>
  r.root.findAll((n) => n.props.testID === id).length > 0;
function parentView(node: ReactTestInstance): ReactTestInstance {
  let parent = node.parent;
  while (parent && parent.type !== View) parent = parent.parent;
  if (!parent) throw new Error('Expected a containing View');
  return parent;
}
const order = (r: TestRenderer.ReactTestRenderer, ids: string[]) => {
  const seen: string[] = [];
  r.root.findAll((n) => {
    const id = n.props.testID as string | undefined;
    if (id && ids.includes(id) && !seen.includes(id)) seen.push(id);
    return false;
  });
  return seen;
};
const menuItems = () => {
  const withItems = mockOptions
    .filter((o) => o.unstable_headerRightItems)
    .at(-1)!;
  const items = (
    withItems.unstable_headerRightItems as () => {
      type: string;
      label: string;
      menu?: { items: { label: string; onPress: () => void }[] };
    }[]
  )();
  return items;
};

beforeEach(() => {
  jest.clearAllMocks();
  resetSeatForTests();
  mockOptions.length = 0;
  mockFollow.follows = [];
  mockFollow.states = new Map();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
  mock.directory.mockResolvedValue(directory as never);
});

test('the pending electorate reserves the map, title and member layout with one loading label', async () => {
  const dimensions = jest
    .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  load('Boothby');
  mock.electorateFor.mockReturnValue(new Promise(() => {}));
  const r = await render(<Electorate />);
  expect(r.root.findByType(SkeletonCrossfade).props).toMatchObject({
    loading: true,
    sectioned: true,
  });
  const host = (id: string) =>
    r.root.find(
      (node) => typeof node.type === 'string' && node.props.testID === id,
    );
  expect(host('electorate-loading').props.accessibilityLabel).toBe(
    'Loading the electorate',
  );
  expect(
    r.root.findAll(
      (node) =>
        typeof node.type === 'string' &&
        node.props.accessibilityRole === 'progressbar',
    ),
  ).toHaveLength(1);
  expect(
    order(r, [
      'electorate-loading-map',
      'electorate-loading-source',
      'electorate-loading-title',
      'electorate-loading-chamber',
      'electorate-loading-follow',
      'electorate-loading-members-heading',
      'electorate-loading-member',
      'electorate-loading-past-heading',
      'electorate-loading-past-0',
      'electorate-loading-past-1',
    ]),
  ).toEqual([
    'electorate-loading-map',
    'electorate-loading-source',
    'electorate-loading-title',
    'electorate-loading-chamber',
    'electorate-loading-follow',
    'electorate-loading-members-heading',
    'electorate-loading-member',
    'electorate-loading-past-heading',
    'electorate-loading-past-0',
    'electorate-loading-past-1',
  ]);
  expect(
    StyleSheet.flatten(host('electorate-loading-map').props.style).height,
  ).toBe(200);
  // Follow's bone is the capsule the button draws, inside the height its
  // touch target takes: a 48 pt bone stood taller than the button it became.
  expect(
    StyleSheet.flatten(host('electorate-loading-follow').props.style).height,
  ).toBe(buttonCapsule);
  expect(
    StyleSheet.flatten(host('electorate-loading-follow-slot').props.style),
  ).toMatchObject({ height: controlHeight.default, justifyContent: 'center' });
  expect(
    host('electorate-loading').findAll(
      (node) =>
        node.props.accessibilityElementsHidden &&
        node.props.importantForAccessibility === 'no-hide-descendants',
    ).length,
  ).toBeGreaterThan(0);
  const member = host('electorate-loading-member');
  let card = member.parent!;
  while (!StyleSheet.flatten(card.props.style)?.backgroundColor)
    card = card.parent!;
  expect(
    StyleSheet.flatten(host('electorate-loading-member-portrait').props.style)
      .backgroundColor,
  ).not.toEqual(StyleSheet.flatten(card.props.style).backgroundColor);
  dimensions.mockRestore();
});

test('the electorate nav centre is blank while loading, and names the seat once its heading has scrolled away', async () => {
  load('Grayndler');
  // Hold the actual seat read so loading is observed separately from completion.
  const seatResult = result(
    c.electorateFor(c.decodeElectorate(pinned(seat('Grayndler').detail_url))),
  );
  let resolve!: (value: typeof seatResult) => void;
  mock.electorateFor.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done as typeof resolve;
      }),
  );
  const r = await render(<Electorate />);
  expect(has(r, 'electorate-loading')).toBe(true);
  expect(r.root.findAllByType(Screen)[0]!.props.barTitle).toBeUndefined();
  expect(mockOptions.some((options) => options.title === 'Electorate')).toBe(
    false,
  );
  // The route's own blank title (stack options) stands until the seat loads.
  for (const options of mockOptions)
    expect(options.headerTitle).toBeUndefined();
  await act(async () => resolve(seatResult));
  // The seat's name is the bar's title, hidden until its heading is under it.
  expect(r.root.findAllByType(Screen)[0]!.props.barTitle).toBe('Grayndler');
  expect(r.root.findByProps({ testID: 'electorate-name' }).props.children).toBe(
    'Grayndler',
  );
  expect(
    r.root.findAll(
      (node) =>
        node.type === 'Text' &&
        node.props.accessibilityRole === 'header' &&
        node.props.children === 'Grayndler',
    ),
  ).not.toHaveLength(0);
  const last = mockOptions.at(-1)!;
  expect(last.title).toBe('Grayndler');
  const bar = (
    last.headerTitle as () => ReactElement<{ title?: string; shown?: boolean }>
  )();
  expect(bar.props).toMatchObject({ title: 'Grayndler', shown: false });
  act(() => r.unmount());
});

test('Grayndler reads in the stated order with no pipeline words', async () => {
  load('Grayndler');
  const r = await render(<Electorate />);
  expect(
    order(r, [
      'electorate-name',
      'electorate-follow',
      'electorate-members',
      'electorate-elections',
      'electorate-census',
      'electorate-end',
    ]),
  ).toEqual([
    'electorate-name',
    'electorate-follow',
    'electorate-members',
    'electorate-elections',
    'electorate-census',
    'electorate-end',
  ]);
  const words = text(r);
  expect(words).toContain('House of Representatives, New South Wales');
  expect(words.match(/House of Representatives/g)).toHaveLength(1);
  expect(words).toContain('Since 2 Mar 1996');
  expect(words).toContain('2025 federal election');
  expect(words).toContain('Census 2021');
  expect(words).toContain(
    'Not adjusted for boundary changes since the Census.',
  );
  expect(words).toContain('Past members');
  for (const banned of [
    'verified',
    'release',
    'observation',
    'service periods',
    'Latest check',
    'Start precision',
    'general',
    'by_election',
    'Related constituencies',
    'Local context',
  ])
    expect(words).not.toContain(banned);
  expect(has(r, 'electorate-region')).toBe(false);
  expect(has(r, 'electorate-authorisation')).toBe(false);
  expect(has(r, 'election-expand-0')).toBe(false);
  expect(has(r, 'electorate-representatives-source')).toBe(true);
  expect(has(r, 'electorate-added-since')).toBe(false);
  await act(async () => r.unmount());
});

test('election rows push the election screen, newest first', async () => {
  // A standard text size: the date shares the title's line.
  const dimensions = jest
    .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  load('Grayndler');
  const r = await render(<Electorate />);
  // On iOS the row is a Link trigger: the link carries the route.
  const links = r.root.findAll(
    (n) => n.props.href?.pathname === '/election' && n.props.asChild,
  );
  expect(links.length).toBeGreaterThan(0);
  expect(links[0]!.props.href.params.seat).toBe(
    seat('Grayndler').electorate_id,
  );
  const firstRow = r.root.find(
    (n) => typeof n.type === 'string' && n.props.testID === 'election-row-0',
  );
  expect(firstRow.findAll((n) => n === links[0])).toHaveLength(1);
  const parties = firstRow.findAllByType(PartyLabel);
  expect(parties[0]!.props.party).toBe('Labor');
  expect(parties[0]!.props.dense).toBeUndefined();
  expect(parties[0]!.props.compact).toBe(true);
  const partyFrame = parentView(parties[0]!);
  expect(StyleSheet.flatten(parentView(partyFrame).props.style).gap).toBe(4);
  // The party link's touch area reaches below its text. A result line
  // gives it that room; only a row with no result reserves 44 pt for it,
  // so no row has an empty band above "after preferences".
  const electionRows = r.root.findAll(
    (n) =>
      typeof n.type === 'string' &&
      /^election-row-\d+$/.test(n.props.testID ?? ''),
  );
  const reserved = electionRows.map((row) => {
    const party = row.findAllByType(PartyLabel)[0];
    return {
      result:
        row.findAll(
          (n) =>
            typeof n.type === 'string' &&
            n.props.testID === `${row.props.testID}-result`,
        ).length > 0,
      minHeight: party
        ? StyleSheet.flatten(parentView(party).props.style)?.minHeight
        : 'no party',
    };
  });
  expect(reserved[0]).toEqual({ result: true, minHeight: undefined });
  for (const row of reserved)
    if (row.minHeight !== 'no party')
      expect(row.minHeight).toBe(row.result ? undefined : minimumTarget);
  // The link's reach is 24 pt below its text, where the result line is.
  // Jest cannot hit-test, so this checks what guarantees the touch: the
  // link asks for that reach, and the result line, a later sibling that
  // would otherwise win the touch there, takes no touches at all.
  const reach = firstRow
    .findAll((n) => typeof n.props.hitSlop === 'object' && !!n.props.onPress)
    .map((n) => n.props.hitSlop.bottom);
  expect(reach.length).toBeGreaterThan(0);
  expect(new Set(reach)).toEqual(
    new Set([minimumTarget - textStyles.secondary.lineHeight]),
  );
  for (const row of electionRows) {
    const result = row.findAll(
      (n) =>
        typeof n.type === 'string' &&
        n.props.testID === `${row.props.testID}-result`,
    )[0];
    if (!result) continue;
    let frame = result.parent!;
    while (typeof frame.type !== 'string') frame = frame.parent!;
    expect(frame.props.testID).toBe(`${row.props.testID}-result-frame`);
    expect(frame.props.pointerEvents).toBe('none');
    // Still read: the line is hidden from touches, not from VoiceOver.
    expect(frame.props.accessibilityElementsHidden).toBeUndefined();
    expect(frame.props.importantForAccessibility).toBeUndefined();
  }
  // VoiceOver hears the party's name, as drawn, never the file's code.
  expect(firstRow.props.accessibilityLabel).toMatch(/, Labor\./);
  expect(firstRow.props.accessibilityLabel).not.toMatch(/\bALP\b/);
  const winner = firstRow.findByType(RecordNameLink);
  expect(winner.props.href).toEqual(
    personRoute('anthony-albanese', 'Anthony Albanese'),
  );
  const stopPropagation = jest.fn();
  jest.mocked(router.push).mockClear();
  act(() => winner.findByType(Text).props.onPress({ stopPropagation }));
  expect(stopPropagation).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith(winner.props.href);

  expect(has(r, 'election-expand-0')).toBe(false);
  // Sweep 1 item 8: the date is on the title's line and never breaks; the
  // result line is the winner's share after preferences from the AEC file.
  // Build 80 sweep: the dot goes with the date, so it never ends a line.
  const line = (id: string) =>
    r.root.find((n) => n.props.testID === id && n.type === Text).props.children;
  expect(line('election-row-0-title')).toBe(
    '2025 federal election ·\u00a03\u00a0May\u00a02025',
  );
  expect(has(r, 'election-row-0-date')).toBe(false);
  // VoiceOver hears the plain words, as before.
  expect(firstRow.props.accessibilityLabel).toMatch(
    /^2025 federal election\. 3 May 2025\. /,
  );
  expect(
    r.root.find(
      (node) =>
        typeof node.type === 'string' &&
        node.props.testID === 'election-row-0-title',
    ).props.accessibilityRole,
  ).toBe('text');
  expect(line('election-row-0-result')).toBe('66.9% after preferences');
  expect(firstRow.props.accessibilityLabel).toContain(
    '66.9% after preferences',
  );
  // The state locator sits beside the outline and is hidden from VoiceOver.
  const locator = r.root.find(
    (n) =>
      n.props.testID === 'electorate-locator' && typeof n.type === 'string',
  );
  expect(locator.props.accessibilityElementsHidden).toBe(true);
  expect(locator.props.importantForAccessibility).toBe('no-hide-descendants');
  await act(async () => r.unmount());
  dimensions.mockRestore();
});

test('at accessibility sizes an election row’s date has its own line, with no dot left at a line’s end', async () => {
  const dimensions = jest
    .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width: 402, height: 874, scale: 3, fontScale: 1.941 });
  try {
    load('Grayndler');
    const r = await render(<Electorate />);
    const line = (id: string) =>
      r.root.find((n) => n.props.testID === id && n.type === Text).props
        .children;
    expect(line('election-row-0-title')).toBe('2025 federal election');
    expect(line('election-row-0-date')).toBe('3\u00a0May\u00a02025');
    // Both lines are word-safe: at the largest sizes the date alone is
    // wider than a phone's column, and must step down, never break inside
    // a number.
    for (const id of ['election-row-0-title', 'election-row-0-date'])
      expect(
        r.root.find((n) => n.props.testID === id && n.type === Text).props
          .wordSafe,
      ).toBe(true);
    const row = r.root.find(
      (n) => n.props.testID === 'election-row-0' && n.props.accessible,
    );
    expect(row.props.accessibilityLabel).toMatch(
      /^2025 federal election\. 3 May 2025\. /,
    );
    await act(async () => r.unmount());
  } finally {
    dimensions.mockRestore();
  }
});

test.each([1, 3.571])(
  'the bar menu at scale %s on the 402pt Duo keeps the full electorate label; Ask drafts without sending',
  async (fontScale) => {
    const dimensions = jest
      .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width: 402, height: 678, scale: 3, fontScale });
    try {
      load('Grayndler');
      const r = await render(<Electorate />);
      const items = menuItems();
      const menu = items.find((i) => i.type === 'menu')!;
      const labels = menu.menu!.items.map((i) => i.label);
      expect(labels).toEqual([
        menuTitle('Set Grayndler as my electorate'),
        'View on a date',
        'Ask about Grayndler',
        'Copy link',
        menuTitle('Open on opax.com.au'),
      ]);
      expect(plainMenuTitle(labels[0]!)).toBe('Set Grayndler as my electorate');
      await act(async () =>
        menu
          .menu!.items.find((i) => i.label === 'Ask about Grayndler')!
          .onPress(),
      );
      // The seat's name goes with it, for Ask's way back.
      expect(mockOpenAsk).toHaveBeenCalledWith(
        { question: 'What has parliament said about Grayndler?' },
        'Grayndler',
      );
      await act(async () => r.unmount());
    } finally {
      dimensions.mockRestore();
    }
  },
);

test("no Set as my electorate when it is already the reader's seat", async () => {
  load('Grayndler');
  (loadChoice as jest.Mock).mockResolvedValueOnce({
    version: 1,
    seatId: seat('Grayndler').electorate_id,
    stateSeatIds: [],
  });
  const r = await render(<Electorate />);
  const menu = menuItems().find((i) => i.type === 'menu')!;
  expect(menu.menu!.items.map((i) => i.label)).toEqual([
    'View on a date',
    'Ask about Grayndler',
    'Copy link',
    menuTitle('Open on opax.com.au'),
  ]);
  // No disabled item anywhere in the menu.
  expect(
    menu.menu!.items.filter((i) => (i as { disabled?: boolean }).disabled),
  ).toEqual([]);
  await act(async () => r.unmount());
});

test('a chosen date shows the members on that date and Back to today', async () => {
  load('Grayndler');
  const r = await render(<Electorate />);
  await act(async () =>
    chooseElectorateDate(seat('Grayndler').electorate_id, '1994-06-01'),
  );
  expect(text(r)).toContain('Member on 1 June 1994');
  expect(has(r, 'electorate-date-latest')).toBe(true);
  const back = r.root.findAll(
    (n) =>
      n.props.testID === 'electorate-date-latest' &&
      typeof n.props.onPress === 'function',
  )[0]!;
  await act(async () => back.props.onPress());
  expect(text(r)).not.toContain('Member on');
  await act(async () => r.unmount());
});

test('a current Victorian region links to the five elected Council members, but historical views do not', async () => {
  const region = seat('Southern Metropolitan', 'vic');
  const detail = c.decodeElectorate(pinned(seat('Richmond', 'vic').detail_url));
  mock.electorateFor.mockResolvedValue(
    result(c.electorateFor({ ...detail, ...region })),
  );
  mockParams.id = region.electorate_id;
  const r = await render(<Electorate />);
  const guide = r.root.findByProps({ testID: 'electorate-vic-result' });
  expect(guide.props.title).toContain(
    '2026 Council result for Southern Metropolitan',
  );
  expect(guide.props.href).toEqual({
    pathname: '/vic-election/[district]',
    params: { district: 'southern-metropolitan' },
  });
  await act(async () =>
    chooseElectorateDate(
      seat('Southern Metropolitan', 'vic').electorate_id,
      '2020-05-01',
    ),
  );
  expect(has(r, 'electorate-vic-result')).toBe(false);
  await act(async () => r.unmount());
});

test('a Victorian district opens the matching 2026 result only on the current view', async () => {
  load('Richmond', 'vic');
  const r = await render(<Electorate />);
  const guide = r.root.findByProps({ testID: 'electorate-vic-result' });
  expect(guide.props.title).toContain('Richmond');
  expect(guide.props.href).toEqual({
    pathname: '/vic-election/[district]',
    params: { district: 'richmond' },
  });
  await act(async () =>
    chooseElectorateDate(seat('Richmond', 'vic').electorate_id, '2020-05-01'),
  );
  expect(has(r, 'electorate-vic-result')).toBe(false);
  await act(async () => r.unmount());
});

test('NSW state seats open their own result and the official address finder', async () => {
  load('Sydney', 'nsw');
  const r = await render(<Electorate />);
  const guide = r.root.findByProps({ testID: 'electorate-nsw-guide' });
  expect(guide.props.external).toBe(true);
  expect(guide.props.title).toContain('Sydney');
  act(() => guide.props.onPress());
  expect(openOnWeb).toHaveBeenCalledWith(
    '/nsw-election-2027/sydney',
    expect.stringContaining('Sydney'),
    { preferNative: false },
  );
  expect(webPageUrl('/nsw-election-2027/sydney')).toMatch(
    /\/nsw-election-2027\/sydney$/,
  );
  act(() =>
    r.root.findByProps({ testID: 'electorate-nsw-finder' }).props.onPress(),
  );
  expect(openSource).toHaveBeenCalledWith(
    'https://elections.nsw.gov.au/elections/find-my-electorate',
    expect.stringContaining('NSW'),
  );
  await act(async () =>
    chooseElectorateDate(seat('Sydney', 'nsw').electorate_id, '2020-05-01'),
  );
  expect(has(r, 'electorate-nsw-guide')).toBe(false);
  await act(async () => r.unmount());
});

test('the federal seat with the same name never opens the state election guide', async () => {
  load('Sydney');
  const r = await render(<Electorate />);
  expect(has(r, 'electorate-nsw-guide')).toBe(false);
  expect(has(r, 'electorate-nsw-finder')).toBe(false);
  await act(async () => r.unmount());
});

test('an abolished electorate still shows its recorded members on a chosen historical date', async () => {
  load('Higgins');
  const r = await render(<Electorate />);
  await act(async () =>
    chooseElectorateDate(seat('Higgins').electorate_id, '2015-06-01'),
  );
  expect(r.root.findAllByType(DatedMembers)).toHaveLength(1);
  expect(text(r)).toContain('Member on 1 June 2015');
  expect(has(r, 'electorate-date-latest')).toBe(true);
  const back = r.root.findAll(
    (node) =>
      node.props.testID === 'electorate-date-latest' &&
      typeof node.props.onPress === 'function',
  )[0]!;
  await act(async () => back.props.onPress());
  expect(r.root.findAllByType(DatedMembers)).toHaveLength(0);
  expect(text(r)).toContain('Past members');
  await act(async () => r.unmount());
});

test('changing an embedded electorate clears the old seat and its chosen date while the new record loads', async () => {
  load('Grayndler');
  const r = await render(
    <ElectorateScreen id={seat('Grayndler').electorate_id} embedded />,
  );
  await act(async () =>
    chooseElectorateDate(seat('Grayndler').electorate_id, '1994-06-01'),
  );
  expect(text(r)).toContain('Member on 1 June 1994');
  const sydney = seat('Sydney');
  const next = result(
    c.electorateFor(c.decodeElectorate(pinned(sydney.detail_url))),
  );
  let finish!: (value: typeof next) => void;
  mock.electorateFor.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () =>
    r.update(
      withNavigationOptions(
        <ElectorateScreen id={sydney.electorate_id} embedded />,
        (options) => mockOptions.push(options),
      ),
    ),
  );
  expect(has(r, 'electorate-loading')).toBe(true);
  expect(has(r, 'electorate-name')).toBe(false);
  await act(async () => finish(next));
  expect(r.root.findByProps({ testID: 'electorate-name' }).props.children).toBe(
    'Sydney',
  );
  expect(text(r)).not.toContain('Member on');
  await act(async () => r.unmount());
});

test('McLeay reads Labor in Past members, including older terms with only a presiding code', async () => {
  load('Grayndler');
  const r = await render(<Electorate />);
  const mcleay = r.root
    .findAllByType(PersonRow)
    .find((n) => n.props.name === 'Leo McLeay')!;
  expect(mcleay.props.party).toBe('Labor');
  expect(mcleay.findByType(PartyLabel).props.party).toBe('Labor');
  expect(text(r)).not.toMatch(/\b(?:SPK|PRES)\b/);
  expect(mcleay.props.detail).toBe('29 Aug 1989 to 13 Mar 1993');
  await act(async () => r.unmount());
});

test('Maribyrnong past members use preferred names, native portraits and person routes without visible legal-name clutter', async () => {
  load('Maribyrnong');
  const r = await render(<Electorate />);
  const rows = r.root.findAllByType(PersonRow);
  for (const [name, slug, legalName, span] of [
    [
      'Bill Shorten',
      'bill-shorten',
      'William Richard Shorten',
      '24 Nov 2007 to 20 Jan 2025',
    ],
    [
      'Bob Sercombe',
      'bob-sercombe',
      'Robert Charles Grant Sercombe',
      '2 Mar 1996 to 17 Oct 2007',
    ],
  ]) {
    const row = rows.find((n) => n.props.name === name)!;
    expect(row.props.href).toEqual(personRoute(slug!));
    expect(row.findByType(CachedPortrait).props).toMatchObject({ name, slug });
    expect(row.props.accessibilityLabel).toBe(
      `${name}, Recorded as ${legalName}, Labor, ${span}`,
    );
    expect(text(r)).not.toContain(legalName);
  }
  const griffiths = rows.find((n) => n.props.name === 'Alan Gordon Griffiths')!;
  expect(griffiths.props.href).toBeUndefined();
  expect(griffiths.findByType(CachedPortrait).props.slug).toBeUndefined();
  await act(async () => r.unmount());
});

test.each([
  ['2022-06-01', 'Bill Shorten', 'bill-shorten', 'William Richard Shorten'],
  [
    '2000-06-01',
    'Bob Sercombe',
    'bob-sercombe',
    'Robert Charles Grant Sercombe',
  ],
])(
  'dated members on %s share the preferred identity and keep the legal name accessible',
  async (asof, name, slug, legalName) => {
    const view = c.electorateFor(
      c.decodeElectorate(pinned(seat('Maribyrnong').detail_url)),
    );
    const r = await render(
      <DatedMembers
        view={view}
        directory={directory}
        asof={asof!}
        onBackToToday={jest.fn()}
      />,
    );
    const row = r.root.findByType(PersonRow);
    expect(row.props.name).toBe(name);
    expect(row.props.href).toEqual(personRoute(slug!));
    expect(row.findByType(CachedPortrait).props).toMatchObject({ name, slug });
    expect(row.props.accessibilityLabel).toContain(`Recorded as ${legalName}`);
    expect(text(r)).not.toContain(legalName);
    await act(async () => r.unmount());
  },
);

test.each([
  ['LEO McLEAY', 'Leo McLeay'],
  ['Bill Shorten', 'Bill Shorten'],
  ['William Richard Shorten', 'William Richard Shorten'],
])(
  'an unresolved roster name %s keeps the casing fallback %s',
  (name, expected) => {
    expect(rosterName(name!)).toBe(expected);
  },
);

test('a history term with a directory ID still links when its local name record is missing', async () => {
  const view = c.electorateFor(
    c.decodeElectorate(pinned(seat('Maribyrnong').detail_url)),
  );
  const jo = Object.values(view.people).find((p) => p.name === 'Jo Briskey')!;
  const term = view.terms.find((t) => t.person_id === jo.person_id)!;
  const r = await render(
    <ElectorateHistory
      view={{
        ...view,
        people: {},
        terms: [{ ...term, end: '2026-11-10', end_precision: 'day' }],
      }}
      directory={directory}
    />,
  );
  const row = r.root.findByType(PersonRow);
  expect(row.props.name).toBe('Jo Briskey');
  expect(row.props.href).toEqual(personRoute('jo-briskey'));
  expect(row.findByType(CachedPortrait).props).toMatchObject({
    name: 'Jo Briskey',
    slug: 'jo-briskey',
  });
  await act(async () => r.unmount());
});

test.each([
  {
    label: 'last party period',
    periods: ['Greens', 'Labor', 'SPK'],
    source: 'SPK',
  },
  { label: 'source party label', periods: ['SPK'], source: 'Labor' },
])(
  'Past members uses the $label before a presiding role',
  async ({ periods, source }) => {
    const view = c.electorateFor(
      c.decodeElectorate(pinned(seat('Grayndler').detail_url)),
    );
    const term = view.terms.find(
      (t) => view.people[t.person_id]?.name === 'LEO McLEAY',
    )!;
    const r = await render(
      <ElectorateHistory
        view={{
          ...view,
          terms: [
            {
              ...term,
              source_party_label: source,
              party_periods: periods.map((party) => ({
                party,
                start: term.start,
                end: term.end,
              })),
            },
          ],
        }}
        directory={{ ...directory, people: result({ ...people, people: [] }) }}
      />,
    );
    expect(r.root.findByType(PersonRow).props.party).toBe('Labor');
    expect(text(r)).toContain('Labor');
    expect(text(r)).not.toMatch(/\b(?:SPK|PRES)\b/);
    await act(async () => r.unmount());
  },
);

test.each([
  { code: 'SPK', role: 'Speaker', period: true },
  { code: 'PRES', role: 'President', period: true },
  { code: ' spk ', role: 'Speaker', period: true },
  { code: 'SPK', role: 'Speaker', period: false },
  { code: 'PRES', role: 'President', period: false },
])(
  'a $code-only history term leaves the party slot empty and says $role',
  async ({ code, role, period }) => {
    const view = c.electorateFor(
      c.decodeElectorate(pinned(seat('Grayndler').detail_url)),
    );
    const term = view.terms[0]!;
    const r = await render(
      <ElectorateHistory
        view={{
          ...view,
          terms: [
            {
              ...term,
              source_party_label: period ? null : code,
              party_periods: period
                ? [{ party: code, start: term.start, end: term.end }]
                : [],
            },
          ],
        }}
        directory={{ ...directory, people: result({ ...people, people: [] }) }}
      />,
    );
    const row = r.root.findByType(PersonRow);
    expect(row.props.party).toBeUndefined();
    expect(row.props.detail).toBe(role);
    expect(row.findAllByType(PartyLabel)).toHaveLength(0);
    expect(text(r)).toContain(role);
    expect(text(r)).not.toMatch(/\b(?:SPK|PRES|Party not recorded)\b/);
    await act(async () => r.unmount());
  },
);

test.each([
  { party: 'SPK', expectedParty: undefined, detail: 'Speaker' },
  { party: 'PRES', expectedParty: undefined, detail: 'President' },
  { party: 'Labor', expectedParty: 'Labor', detail: 'Since 1996' },
  { party: 'Independent', expectedParty: 'Independent', detail: 'Since 1996' },
])(
  'current representative party $party has no pipeline code',
  async ({ party, expectedParty, detail }) => {
    const member = seat('Grayndler').representatives[0]!;
    const r = await render(
      <RepresentativeRows
        rows={[{ ...member, party }]}
        directory={{ ...directory, people: result({ ...people, people: [] }) }}
        id="representative"
        detailFor={() => 'Since 1996'}
      />,
    );
    const row = r.root.findByType(PersonRow);
    expect(row.props.party).toBe(expectedParty);
    expect(row.props.detail).toBe(detail);
    expect(row.findAllByType(PartyLabel)).toHaveLength(expectedParty ? 1 : 0);
    expect(text(r)).not.toMatch(/\b(?:SPK|PRES|Party not recorded)\b/);
    await act(async () => r.unmount());
  },
);

test('a changed followed electorate shows its Added since group after the title block', async () => {
  load('Grayndler');
  const id = seat('Grayndler').electorate_id;
  const follow = { kind: 'electorate', id, title: 'Grayndler', followedAt: 1 };
  mockFollow.follows = [follow];
  mockFollow.states = new Map([
    [
      `electorate:${id}`,
      {
        status: 'ready',
        title: 'Grayndler',
        current: {},
        keys: [],
        changes: [
          {
            marker: 'election',
            text: 'Election result added',
            citation: 'AEC',
            asAt: '2025-05-03',
          },
        ],
      },
    ],
  ]);
  const r = await render(<Electorate />);
  expect(
    order(r, [
      'electorate-follow',
      'electorate-added-since',
      'electorate-members',
    ]),
  ).toEqual([
    'electorate-follow',
    'electorate-added-since',
    'electorate-members',
  ]);
  await act(async () => r.unmount());
});

test('a followed electorate with no change draws no Added since group', async () => {
  load('Grayndler');
  const id = seat('Grayndler').electorate_id;
  mockFollow.follows = [
    { kind: 'electorate', id, title: 'Grayndler', followedAt: 1 },
  ];
  mockFollow.states = new Map([
    [
      `electorate:${id}`,
      {
        status: 'ready',
        title: 'Grayndler',
        current: {},
        keys: [],
        changes: [],
      },
    ],
  ]);
  const r = await render(<Electorate />);
  expect(has(r, 'electorate-follow')).toBe(true);
  expect(has(r, 'electorate-added-since')).toBe(false);
  await act(async () => r.unmount());
});

test.each(['Grayndler', 'Ballarat'])(
  'the electorate page links to grants in %s',
  async (name) => {
    load(name);
    const r = await render(<Electorate />);
    const link = r.root
      .findAllByType(LinkRow)
      .find((n) => n.props.testID === 'seat-grants-all');
    expect(link?.props.title).toBe(`Grants in ${name}`);
    expect(link?.props.href).toEqual(
      grantsRoute({ jur: 'federal', seat: name, state: seat(name).state_code }),
    );
    await act(async () => r.unmount());
  },
);

test.each([
  ['Richmond', 'vic'],
  ['New South Wales', 'federal'],
  ['Higgins', 'federal'],
])(
  'the electorate page has no seat grants link for %s',
  async (name, jurisdiction) => {
    load(name, jurisdiction);
    const r = await render(<Electorate />);
    expect(has(r, 'seat-grants-all')).toBe(false);
    await act(async () => r.unmount());
  },
);

test('a Victorian district shows its region row and the authorisation foot, and no grants', async () => {
  load('Richmond', 'vic');
  const r = await render(<Electorate />);
  expect(text(r)).toContain('Legislative Assembly district, Victoria');
  expect(text(r)).toContain('In Northern Metropolitan');
  expect(has(r, 'electorate-authorisation')).toBe(true);
  expect(has(r, 'seat-grants')).toBe(false);
  const labels = menuItems()
    .find((i) => i.type === 'menu')!
    .menu!.items.map((i) => i.label);
  expect(labels.map(plainMenuTitle)).not.toContain(
    'Set Richmond as my electorate',
  );
  await act(async () => r.unmount());
});

test.each([
  ['sa_ha', 'South Australian House of Assembly'],
  ['tas_ha', 'Tasmanian House of Assembly'],
  ['tas_lc', 'Tasmanian Legislative Council'],
  ['nsw_lc', 'New South Wales Legislative Council'],
  ['act_la', 'ACT Legislative Assembly'],
])(
  'the %s electorate heading names the right house and state once',
  (chamber, expected) => {
    const seats = index.electorates.filter((s) => s.chamber === chamber);
    expect(seats.length).toBeGreaterThan(0);
    for (const seat of seats)
      expect(
        identityLine({
          chamber: seat.chamber,
          jurisdiction: seat.jurisdiction,
          state: seat.state_code,
        }),
      ).toBe(expected);
  },
);

test('a Senate seat lists six members then one face-stack row to the members list', async () => {
  load('New South Wales');
  const r = await render(<Electorate />);
  expect(text(r)).toContain('Senate, New South Wales');
  expect(has(r, 'electorate-members-all')).toBe(true);
  expect(text(r)).toContain('Members');
  await act(async () => r.unmount());
});

test('not found and failure states', async () => {
  mockParams.id = 'el_000000000000000000000000';
  let r = await render(<Electorate />);
  // The shared not-found pattern (sweep 2, item 2): centred on paper, one
  // voice, no full stop, and the electorate directory to search.
  expect(unavailable(r, 'electorate-error')).toBe(
    'This electorate isn’t in OPAX',
  );
  const missing = r.root
    .findAllByType(ContentUnavailable)
    .find((node) => node.props.testID === 'electorate-error')!;
  expect(missing.props.body).toBe('It may have been renamed or abolished.');
  expect(missing.props.action.label).toBe('Search electorates');
  act(() => missing.props.action.onPress());
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/directory',
    params: { kind: 'electorate' },
  });
  // A page of its own, like Members and topics: the loading page centred
  // drew the block 57 pt low on the device. Nothing to refresh.
  const page = r.root.findByType(Screen);
  expect(page.props.centred).toBe(true);
  expect(page.props.grouped).toBeFalsy();
  expect(page.props.refreshControl).toBeUndefined();
  await act(async () => r.unmount());
  mockParams.id = seat('Grayndler').electorate_id;
  mock.electorateFor.mockRejectedValue(new ApiError('http', 'nope'));
  r = await render(<Electorate />);
  expect(unavailable(r, 'electorate-error')).toBe(
    'This electorate couldn’t be loaded.',
  );
  expect(has(r, 'electorate-retry')).toBe(true);
  await act(async () => r.unmount());
});

test('a missing electorate under the glass bar centres with the other not-found pages', async () => {
  // Sweep 2 lane A: only this route's bar is glass (iOS 26 and later), so
  // the page runs under it and the centred block sat half the bar's height
  // (58 pt) low on the device. The block is padded by the bar.
  const descriptor = Object.getOwnPropertyDescriptor(Platform, 'Version')!;
  const padding = async (version: number) => {
    Object.defineProperty(Platform, 'Version', {
      configurable: true,
      value: version,
    });
    mockParams.id = 'el_000000000000000000000000';
    const r = await render(
      <HeaderHeightContext.Provider value={116}>
        <Electorate />
      </HeaderHeightContext.Provider>,
    );
    const block = r.root.find(
      (node) =>
        node.props.testID === 'electorate-not-found' &&
        typeof node.type !== 'string',
    );
    expect(
      block.findAllByType(ContentUnavailable).map((n) => n.props.testID),
    ).toEqual(['electorate-error']);
    const value = StyleSheet.flatten(block.props.style).paddingBottom;
    await act(async () => r.unmount());
    return value;
  };
  try {
    expect(await padding(26)).toBe(116);
    // An opaque bar (iOS 18.4 to 25) sits above the page: nothing to lift.
    expect(await padding(18)).toBe(0);
  } finally {
    Object.defineProperty(Platform, 'Version', descriptor);
  }
});

test('loading draws a skeleton, never empty copy', async () => {
  load('Grayndler');
  mock.directory.mockReturnValue(new Promise(() => undefined) as never);
  const r = await render(<Electorate />);
  expect(has(r, 'electorate-loading')).toBe(true);
  expect(text(r)).not.toMatch(/No member|couldn’t/);
  await act(async () => r.unmount());
});

test('the election screen orders candidates and marks the winner Elected', async () => {
  load('Grayndler');
  const detail = c.decodeElectorate(pinned(seat('Grayndler').detail_url));
  const newest = [...detail.elections].sort((a, b) =>
    b.election.poll_date.localeCompare(a.election.poll_date),
  )[0]!;
  mockParams.seat = seat('Grayndler').electorate_id;
  mockParams.key = newest.election_id;
  const r = await render(<Election />);
  const words = text(r);
  expect(words).toContain('2025 federal election');
  expect(words).toContain('Grayndler, 3 May 2025');
  expect(words).toContain('First preferences');
  expect(has(r, 'election-candidate-0-elected')).toBe(true);
  expect(has(r, 'election-source')).toBe(true);
  mockParams.key = 'missing';
  const missing = await render(<Election />);
  expect(unavailable(missing, 'election-missing')).toBe(
    'This election couldn’t be found.',
  );
  await act(async () => missing.unmount());
});

test('dates at their stated precision', () => {
  expect(
    termSpan({
      start: '1993-03-13',
      start_precision: 'day',
      end: '1996-01-29',
      end_precision: 'day',
    }),
  ).toBe('13 Mar 1993 to 29 Jan 1996');
  expect(
    termSpan({
      start: '1993-01-01',
      start_precision: 'year',
      end: '1996-01-29',
      end_precision: 'day',
    }),
  ).toBe('From 1993 to 29 Jan 1996');
  const terms = [
    {
      person_id: 'p',
      start: '1996-03-02',
      start_precision: 'day',
      end: null,
      end_precision: 'open',
    },
  ];
  expect(sinceLine(terms, 'p')).toBe('Since 2 Mar 1996');
  expect(
    sinceLine([{ ...terms[0]!, start_precision: 'approximate' }], 'p'),
  ).toBeNull();
  expect(
    identityLine({ chamber: 'vic_lc', jurisdiction: 'vic', state: 'vic' }),
  ).toBe('Legislative Council region, Victoria');
});

// The authorisation line is Victorian election material: Victorian pages
// only. Richmond is the pinned Victorian district; the others are the same
// file and directory row read as another jurisdiction.
const asJurisdiction = (jurisdiction: string) => {
  const s = seat('Richmond', 'vic');
  const raw = {
    ...(pinned(s.detail_url) as Record<string, unknown>),
    jurisdiction,
    state_code: jurisdiction,
  };
  mock.electorateFor.mockResolvedValue(
    result(c.electorateFor(c.decodeElectorate(raw))),
  );
  mockParams.id = s.electorate_id;
  mockParams.seat = s.electorate_id;
  mock.directory.mockResolvedValue({
    ...directory,
    electorates: result({
      ...index,
      electorates: index.electorates.map((e) =>
        e.electorate_id === s.electorate_id
          ? { ...e, jurisdiction, state_code: jurisdiction }
          : e,
      ),
    }),
  } as never);
};

describe('the authorisation line is Victorian only', () => {
  afterEach(() => {
    mock.directory.mockResolvedValue(directory as never);
  });
  test.each([
    ['nsw', false],
    ['qld', false],
    ['vic', true],
  ])('a %s state electorate: authorisation line %s', async (j, shown) => {
    asJurisdiction(j);
    const r = await render(<Electorate />);
    expect(has(r, 'electorate-authorisation')).toBe(shown);
    expect(text(r).includes(AUTHORISATION_LINE)).toBe(shown);
    await act(async () => r.unmount());
  });
  test('a federal electorate has none', async () => {
    load('Higgins');
    const r = await render(<Electorate />);
    expect(has(r, 'electorate-authorisation')).toBe(false);
    expect(text(r).includes(AUTHORISATION_LINE)).toBe(false);
    await act(async () => r.unmount());
  });
  test.each([
    ['nsw', false],
    ['vic', true],
  ])('Members for a %s state seat: authorisation line %s', async (j, shown) => {
    asJurisdiction(j);
    const r = await render(<Members />);
    expect(text(r).includes(AUTHORISATION_LINE)).toBe(shown);
    await act(async () => r.unmount());
  });
});

describe('while the Victorian Parliament’s term has ended for an election', () => {
  const TERM =
    'Parliament’s term ended on 3 November for the 28 November election';
  const assembly = (value: string | null) =>
    mock.directory.mockResolvedValue({
      ...directory,
      electorates: result({
        ...index,
        electorates: index.electorates.map((e) =>
          e.chamber === 'vic_la' ? { ...e, dissolved_for: value } : e,
        ),
      }),
    } as never);
  afterEach(() => {
    mock.directory.mockResolvedValue(directory as never);
  });
  const heading = (r: TestRenderer.ReactTestRenderer) =>
    r.root.findAll(
      (n) =>
        n.props.testID === 'electorate-members-heading' &&
        typeof n.props.title === 'string',
    )[0]!.props.title;
  const details = (r: TestRenderer.ReactTestRenderer) =>
    r.root
      .findAllByType(PersonRow)
      .filter((n) => /^(electorate-member|members)-/.test(n.props.testID ?? ''))
      .map((n) => n.props.detail ?? null);

  test.each([
    ['Richmond', 'Last member', 'Member'],
    ['Northern Metropolitan', 'Last members', 'Members'],
  ])(
    'the electorate page for %s heads the section "%s" with the term line, and no "Since"',
    async (name, last, sitting) => {
      load(name, 'vic');
      assembly('2026-11-28');
      let r = await render(<Electorate />);
      expect(heading(r)).toBe(last);
      expect(text(r)).toContain(TERM);
      expect(details(r).length).toBeGreaterThan(0);
      expect(details(r).every((d) => d === null)).toBe(true);
      await act(async () => r.unmount());
      // Once the result is loaded the section is the members' again.
      assembly(null);
      r = await render(<Electorate />);
      expect(heading(r)).toBe(sitting);
      expect(text(r)).not.toContain(TERM);
      expect(has(r, 'electorate-term-ended')).toBe(false);
      await act(async () => r.unmount());
    },
  );

  test.each([
    ['Richmond', 'Last member', 'Member'],
    ['Northern Metropolitan', 'Last members', 'Members'],
  ])(
    'View on a date for %s: from the day the term ended the section is "%s" with the term line; before it, dated history',
    async (name, last, dated) => {
      load(name, 'vic');
      assembly('2026-11-28');
      // The day the term ended, the day the live seat files hold a roster
      // for, and any later day.
      for (const day of ['2026-11-03', '2026-11-10', '2026-11-28']) {
        mockParams.asof = day;
        const r = await render(<Electorate />);
        expect({ day, heading: heading(r) }).toEqual({ day, heading: last });
        expect(text(r)).toContain(TERM);
        expect(text(r)).not.toMatch(/Members? on \d/);
        await act(async () => r.unmount());
      }
      // The day before, and the pinned roster's own day: dated history.
      for (const day of ['2026-11-02', '2026-09-09']) {
        mockParams.asof = day;
        const r = await render(<Electorate />);
        expect({ day, heading: heading(r) }).toEqual({
          day,
          heading: `${dated} on ${formatDate(day)}`,
        });
        expect(text(r)).not.toContain(TERM);
        expect(has(r, 'electorate-term-ended')).toBe(false);
        await act(async () => r.unmount());
      }
      // Once the result is loaded a later date is dated history again.
      assembly(null);
      mockParams.asof = '2026-11-10';
      const r = await render(<Electorate />);
      expect(heading(r)).toBe(`${dated} on ${formatDate('2026-11-10')}`);
      expect(text(r)).not.toContain(TERM);
      await act(async () => r.unmount());
    },
  );

  test('a federal seat in Victoria is untouched, on today’s view and on a date', async () => {
    load('Higgins');
    assembly('2026-11-28');
    mockParams.asof = '2026-11-10';
    const dated = await render(<Electorate />);
    expect(heading(dated)).toBe(`Member on ${formatDate('2026-11-10')}`);
    expect(has(dated, 'electorate-term-ended')).toBe(false);
    await act(async () => dated.unmount());
    delete mockParams.asof;
    const r = await render(<Electorate />);
    expect(has(r, 'electorate-term-ended')).toBe(false);
    await act(async () => r.unmount());
  });

  test('the region’s members page is titled "Last members for", with the term line and no "Since"', async () => {
    const region = seat('Northern Metropolitan', 'vic');
    load('Northern Metropolitan', 'vic');
    mockParams.seat = region.electorate_id;
    const title = (r: TestRenderer.ReactTestRenderer) =>
      r.root
        .findAllByType(Heading)
        .find((node) => node.props.testID === 'members-title')!.props.children;
    assembly('2026-11-28');
    let r = await render(<Members />);
    expect(title(r)).toBe(`Last members for ${region.name}`);
    expect(text(r)).toContain(TERM);
    expect(details(r).length).toBe(region.representatives.length);
    expect(details(r).every((d) => d === null)).toBe(true);
    await act(async () => r.unmount());
    expect(membersTitle(region, true).bar).toBe('Last members');
    // A state's senators are never "last members".
    expect(membersTitle(seat('New South Wales'), true).page).toBe(
      'Senators for New South Wales',
    );
    assembly(null);
    r = await render(<Members />);
    expect(title(r)).toBe(`Members for ${region.name}`);
    expect(has(r, 'members-term-ended')).toBe(false);
    await act(async () => r.unmount());
  });
});

test('the Members page uses the system page-heading role', async () => {
  load('New South Wales');
  mockParams.seat = seat('New South Wales').electorate_id;
  const r = await render(<Members />);
  const heading = r.root
    .findAllByType(Heading)
    .find((node) => node.props.testID === 'members-title')!;
  expect(heading.props.kind).toBe('page');
  expect(heading.props.children).toBe('Senators for New South Wales');
  await act(async () => r.unmount());
});

test('a Members link to a seat not in the release says so, never loads for good', async () => {
  load('New South Wales');
  mockParams.seat = 'fixture-removed-seat';
  const r = await render(<Members />);
  // The shared not-found pattern (sweep 2, item 2).
  expect(unavailable(r, 'members-missing')).toBe(
    'These members aren’t in OPAX',
  );
  const missing = r.root
    .findAllByType(ContentUnavailable)
    .find((node) => node.props.testID === 'members-missing')!;
  expect(missing.props.symbol).toBe('person.crop.circle');
  expect(missing.props.body).toBe('The list may have changed.');
  expect(missing.props.action.label).toBe('Browse parliamentarians');
  act(() => missing.props.action.onPress());
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/directory',
    params: { kind: 'person' },
  });
  expect(r.root.findByType(Screen).props.centred).toBe(true);
  await act(async () => r.unmount());
});

test('electorate content uses the shared loader while its headers and source bands keep their spacing', async () => {
  const dimensions = jest
    .spyOn(jest.requireActual('react-native'), 'useWindowDimensions')
    .mockReturnValue({ width: 402, height: 874, scale: 3, fontScale: 1 });
  load('Boothby');
  const r = await render(<Electorate />);
  expect(r.root.findByType(SkeletonCrossfade).props).toMatchObject({
    loading: false,
    ready: true,
  });
  const headers = r.root.findAllByType(SectionHeader);
  expect(headers.length).toBeGreaterThan(0);
  for (const header of headers) {
    expect(header.props.compact).toBeUndefined();
    expect(
      StyleSheet.flatten(header.findByType(View).props.style).minHeight,
    ).toBe(44);
  }
  const sources = r.root.findAllByType(SourceAffordance);
  expect(sources.length).toBeGreaterThan(0);
  for (const source of sources) {
    expect(source.props.overlap).toBe(false);
    const target = source.find(
      (node) => typeof node.props.style === 'function',
    );
    expect(
      StyleSheet.flatten(target.props.style({ pressed: false })).marginTop,
    ).toBeUndefined();
  }
  dimensions.mockRestore();
});

// Badgerys Creek (NSW Legislative Assembly, 2025 boundary): no roster, no
// term and no member, and a source list holding the boundary file and the
// statewide Legislative Council's, cited only by the seat's relation to that
// chamber. The member block named that Council source under "No member is
// recorded for this seat yet".
describe('a seat with no member recorded', () => {
  const council = 'New South Wales statewide Legislative Council constituency';
  function badgerysCreek() {
    const raw = structuredClone(pinned(seat('Grayndler').detail_url)) as {
      sources: Record<string, { label: string; source_id: string }>;
      rosters: unknown[];
      terms: unknown[];
      representatives: unknown[];
      people: Record<string, unknown>;
      representation_status: string;
      representation_as_of: string | null;
      relations: { sources: string[] }[];
    };
    const [first] = Object.values(raw.sources);
    raw.sources.source_council = {
      ...first!,
      source_id: 'source_council',
      label: council,
    };
    raw.relations = raw.relations.map((relation) => ({
      ...relation,
      sources: ['source_council'],
    }));
    raw.rosters = [];
    raw.terms = [];
    raw.representatives = [];
    raw.people = {};
    raw.representation_status = 'unknown';
    raw.representation_as_of = null;
    return c.electorateFor(c.decodeElectorate(raw));
  }

  test('the member block cites roster, term and member sources only', () => {
    const empty = badgerysCreek();
    expect(empty.representatives.sources).toEqual([]);
    // The seat's own list still holds every file, the Council's included.
    expect(empty.identity.sources.map((s) => s.label)).toContain(council);
    // A seat with members cites its service records, roster and identities,
    // and none of its boundary, election or Census files.
    const labels = (name: string) =>
      c
        .electorateFor(c.decodeElectorate(pinned(seat(name).detail_url)))
        .representatives.sources.map((s) => s.label)
        .sort();
    expect(labels('Grayndler')).toEqual([
      'OPAX existing parliamentary person identifiers',
      'OPAX federal roster reconciled against APH, 2026-09-04',
      'OpenAustralia parliamentary service records',
    ]);
  });

  test('an abolished seat keeps its past members’ identity source', () => {
    // Higgins has no present member and no roster: only its past members'
    // identities cite the identifiers file.
    const detail = c.decodeElectorate(pinned(seat('Higgins').detail_url));
    expect(detail.representatives).toEqual([]);
    expect(
      c.electorateFor(detail).representatives.sources.map((s) => s.label),
    ).toContain('OPAX existing parliamentary person identifiers');
  });

  test('the page says so and draws no source line under it', async () => {
    const s = seat('Grayndler');
    mock.electorateFor.mockResolvedValue(result(badgerysCreek()));
    mockParams.id = s.electorate_id;
    const r = await render(<Electorate />);
    const members = r.root.find(
      (n) => n.props.testID === 'electorate-members' && n.type === View,
    );
    expect(
      members.findAll((n) => n.props.testID === 'electorate-no-member').length,
    ).toBeGreaterThan(0);
    expect(
      members.findAll(
        (n) => n.props.testID === 'electorate-representatives-source',
      ),
    ).toHaveLength(0);
    const words = members
      .findAll((n) => n.type === 'Text')
      .map((n) => [n.props.children].flat(9).join(''))
      .join(' ');
    expect(words).toContain('No member is recorded for this seat yet.');
    expect(words).not.toContain('Legislative Council');
    // The caveat the hidden source line carried is said in place.
    expect(words).toContain(
      'A date with no recorded member does not establish a vacancy.',
    );
    await act(async () => r.unmount());
  });
});

test('the final winner is clear even when another candidate led on first preferences', async () => {
  load('Bradfield');
  const detail = c.decodeElectorate(pinned(seat('Bradfield').detail_url));
  const poll = detail.elections.find(
    (e) => e.election.poll_date === '2025-05-03',
  )!;
  mockParams.seat = seat('Bradfield').electorate_id;
  mockParams.key = poll.election_id;
  const r = await render(<Election />);
  try {
    const words = text(r);
    expect(has(r, 'election-outcome')).toBe(true);
    expect(words).toContain(
      'Nicolette Boele won by 26 votes after preferences. Gisele Kapterian led on first preferences.',
    );
    expect(words.indexOf('won by')).toBeLessThan(
      words.indexOf('First preferences'),
    );
    expect(has(r, 'election-candidate-1-elected')).toBe(true);
    expect(has(r, 'election-source')).toBe(true);
  } finally {
    await act(async () => r.unmount());
  }
});

test('an unrecorded affiliation cannot open a party profile or imply independence', async () => {
  load('Moore');
  const detail = c.decodeElectorate(pinned(seat('Moore').detail_url));
  const poll = detail.elections.find(
    (e) => e.election.poll_date === '2025-05-03',
  )!;
  mockParams.seat = seat('Moore').electorate_id;
  mockParams.key = poll.election_id;
  const r = await render(<Election />);
  try {
    const row = r.root
      .findAllByType(PersonRow)
      .find((item) => item.props.name === 'Ian Goodenough')!;
    expect(row.props.party).toBeNull();
    expect(row.findAllByType(PartyLabel)[0]!.props.party).toBeNull();
    expect(text(r)).toContain('Party not recorded');
    expect(
      row.findAll((n) =>
        n.props.accessibilityActions?.some((a) => a.name === 'party'),
      ),
    ).toHaveLength(0);
  } finally {
    await act(async () => r.unmount());
  }
});

function councilFixture() {
  const base = seat('New South Wales');
  const detail = c.decodeElectorate(pinned(base.detail_url));
  const capacity = base.representatives.length + 1;
  const row = { ...base, capacity, chamber: 'nsw_lc', jurisdiction: 'nsw' };
  const roster = {
    as_of: row.representation_as_of!,
    capacity,
    complete: true,
    members: row.representatives.map(({ person_id, party }) => ({
      person_id,
      party,
    })),
    sources: ['list'],
  };
  const record = {
    ...detail,
    ...row,
    rosters: [{ ...roster, as_of: '1999-01-01', sources: ['old'] }, roster],
    sources: {
      ...detail.sources,
      list: {
        label: 'Council list',
        url: 'https://www.parliament.nsw.gov.au/list.pdf',
        source_id: 'list',
      },
      old: {
        label: 'Old list',
        url: 'https://www.parliament.nsw.gov.au/old.pdf',
        source_id: 'old',
      },
    },
  };
  mock.directory.mockResolvedValue({
    ...directory,
    electorates: result({ ...index, electorates: [row] }),
  } as never);
  mockParams.id = mockParams.seat = row.electorate_id;
  return record;
}

test('a short council roster shows the dated count on both screens and links only its matching list', async () => {
  const record = councilFixture();
  mock.electorateFor.mockResolvedValue(result(c.electorateFor(record)));
  const count = `${record.representatives.length} members listed for ${record.capacity} seats`;
  const r = await render(<Electorate />);
  expect(text(r)).toContain(count);
  expect(text(r)).not.toContain(`All ${record.representatives.length} members`);
  expect(text(r)).toContain('View the listed members');
  await act(async () => r.unmount());
  const m = await render(<Members />);
  expect(text(m)).toContain(count);
  expect(text(m)).toContain(formatDate(record.representation_as_of!, 'short'));
  expect(text(m)).toContain('doesn’t confirm a vacancy');
  const line = m.root
    .findAllByProps({ testID: 'members-source' })
    .find((n) => n.props.originals);
  expect(line?.props.originals.map((s: { url: string }) => s.url)).toEqual([
    record.sources.list.url,
  ]);
  await act(async () => m.unmount());
});

test('an older or missing detail leaves the dated list without an invented source or term starts', async () => {
  const record = councilFixture();
  mock.electorateFor
    .mockResolvedValueOnce(
      result(
        c.electorateFor({ ...record, representation_as_of: '1999-01-01' }),
      ),
    )
    .mockRejectedValueOnce(new Error('offline'));
  for (let i = 0; i < 2; i++) {
    const m = await render(<Members />);
    expect(text(m)).toContain('members listed for');
    const line = m.root
      .findAllByProps({ testID: 'members-source' })
      .find((n) => n.props.citation);
    expect(line?.props.citation).toBe('OPAX electorate record');
    expect(line?.props.originals ?? []).toEqual([]);
    expect(m.root.findAllByType(PersonRow).every((n) => !n.props.detail)).toBe(
      true,
    );
    await act(async () => m.unmount());
  }
});

test('same date and count alone cannot identify a roster', () => {
  const record = councilFixture();
  const roster = record.rosters[1]!;
  const duplicate = {
    ...roster,
    members: roster.members.map((m, i) => (i ? m : roster.members[1]!)),
  };
  expect(
    c.electorateFor({ ...record, rosters: [duplicate] }).rosterSources,
  ).toEqual([]);
});
