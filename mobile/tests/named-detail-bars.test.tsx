import { measureBarTitle } from './bar-title-metrics';
import { act } from 'react';
import { router, type NativeStackHeaderItem } from 'expo-router';
import TestRenderer from 'react-test-renderer';
import {
  Animated,
  Dimensions,
  Platform,
  SectionList,
  StyleSheet,
  View,
  ScrollView,
} from 'react-native';
import {
  HeaderHeightContext,
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import DivisionHistory from '../src/features/directories/DivisionHistory';
import Members from '../src/features/your-mp/Members';
import Agencies from '../src/features/money-public/Agencies';
import Program from '../src/features/money-public/Program';
import { MoneyList, TitleAlias } from '../src/features/money-public/parts';
import { RouteOptions } from '../src/navigation/preview';
import { rootBackTitle } from '../src/navigation/stack/screen';
import { publicMoneyScreens } from '../src/navigation/stack/public-money';
import { billsScreens } from '../src/navigation/stack/bills';
import { catalogs } from '../src/api/runtime';
import { Screen, TitleAnchor } from '../src/design/layout';
import { Heading } from '../src/design/text';
import { loadDivisionHistory } from '../src/features/directories/division-data';
import {
  useNamedBackOptions,
  useNamedBackTitle,
} from '../src/navigation/useNamedBackOptions';
import {
  BarTitle,
  barTitleShift,
  barTitleWidth,
  retreatBarTitle,
  barTitleCandidates,
  useTitleOnScroll,
} from '../src/navigation/useTitleOnScroll';
import { menuTitle } from '../src/design/menu-title';

const mockParams = { seat: 'federal-senate-nsw-new-south-wales' };
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useSegments: () => [],
}));
jest.mock('../src/api/runtime', () => ({
  catalogs: { directory: jest.fn(), electorateFor: jest.fn() },
}));
jest.mock('../src/features/directories/division-data', () => ({
  loadDivisionHistory: jest.fn(),
}));
jest.mock('../src/features/money-public/runtime', () => ({
  money: {
    agencies: jest.fn(() => new Promise(() => {})),
    grants: jest.fn(() => new Promise(() => {})),
  },
}));

let view: TestRenderer.ReactTestRenderer | undefined;
afterEach(() => {
  if (view) act(() => view!.unmount());
  view = undefined;
});

function nativeMeasurements() {
  const pending: Parameters<View['measure']>[0][] = [];
  const measure = jest.fn((done: Parameters<View['measure']>[0]) => {
    pending.push(done);
  });
  const node = { measure } as unknown as View;
  return {
    node,
    ref: { current: node } as React.RefObject<View | null>,
    measure,
    answer: (request: number, pageY: number, height = 80, width = 300) =>
      act(async () => {
        await Promise.resolve();
        pending[request]!(0, 0, width, height, 0, pageY);
      }),
  };
}

function navigationFor(...names: string[]) {
  const routes = names.map((name, i) => ({ name, key: `route-${i}` }));
  return {
    route: routes.at(-1)!,
    navigation: {
      getState: () => ({ index: routes.length - 1, routes }),
      setOptions: jest.fn(),
      isFocused: () => true,
      addListener: () => () => {},
    },
  };
}

test.each([
  [['index', 'explore/index', 'explore/[tool]'], 'Tools'],
  [['bills', 'bill/[key]', 'bill-text/[key]', 'division-history'], 'Back'],
  [['index', 'leads', 'lead/[id]', 'money-item'], 'Back'],
  [['index', 'explore/[tool]'], 'Today'],
  [['bills', 'bill/[key]'], 'Bills'],
  [['index', 'grants', 'grant-program'], 'Grants'],
  [['your-mp', 'members'], 'Your MP'],
  [['index', 'bill/[key]', 'bill-text/[key]'], 'Back'],
  [['index'], undefined],
] as const)('%j supplies the named back options %s', (names, title) => {
  const { route, navigation } = navigationFor(...names);
  let options: ReturnType<typeof useNamedBackOptions> = {};
  let backTitle: string | undefined;
  function Probe() {
    options = useNamedBackOptions();
    backTitle = useNamedBackTitle();
    return null;
  }
  act(() => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <Probe />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  expect(backTitle).toBe(title);
  expect(options).toEqual(
    title
      ? {
          headerBackButtonDisplayMode: 'default',
          headerBackTitle: title,
          headerBackButtonMenuEnabled: true,
        }
      : {},
  );
  const first = options;
  act(() => {
    view!.update(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <Probe />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  expect(options).toBe(first);
});

test('named back options leave Android to its native header', () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  let options: ReturnType<typeof useNamedBackOptions> | undefined;
  function Probe() {
    options = useNamedBackOptions();
    return null;
  }
  try {
    act(() => {
      view = TestRenderer.create(<Probe />);
    });
    expect(options).toEqual({});
  } finally {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: original,
    });
  }
});

test.each(['grants', 'money-record', 'largest-grants'])(
  '%s pushed from Grants reserves the Commonwealth grants pill drawn by its stack',
  (destination) => {
    const { route, navigation } = navigationFor('index', 'grants', destination);
    const options: Record<string, unknown> = {};
    navigation.setOptions.mockImplementation((next) =>
      Object.assign(options, next),
    );
    function Probe() {
      useTitleOnScroll({ current: null }, 'Destination');
      return null;
    }
    act(() => {
      view = TestRenderer.create(
        <NavigationContext.Provider value={navigation as never}>
          <NavigationRouteContext.Provider value={route}>
            <Probe />
          </NavigationRouteContext.Provider>
        </NavigationContext.Provider>,
      );
    });
    const inline = (options.headerTitle as () => React.ReactElement)();
    expect(rootBackTitle(navigation, route.key)).toBe('Commonwealth grants');
    expect(inline.props.backTitle).toBe('Commonwealth grants');
    expect(
      barTitleWidth(402, 2, undefined, inline.props.backTitle, 160),
    ).toBeLessThan(barTitleWidth(402, 2, undefined, 'Grants', 50));
  },
);

test.each([
  ['grants', 'Grants'],
  ['largest-grants', 'Largest grants'],
  ['index', 'Today'],
])('Program from %s draws and reserves %s', async (previous, backTitle) => {
  const { route, navigation } = navigationFor(
    'index',
    previous,
    'grant-program',
  );
  const registration = publicMoneyScreens().find(
    (screen) => screen.props.name === 'grant-program',
  )!;
  const options: Record<string, unknown> = registration.props.options({
    route,
    navigation,
  });
  expect(options).toMatchObject({
    headerBackTitle: backTitle,
    headerBackButtonDisplayMode: 'default',
    headerBackButtonMenuEnabled: true,
  });
  navigation.setOptions.mockImplementation((next) =>
    Object.assign(options, next),
  );
  await act(async () => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <Program />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  expect(options).toMatchObject({
    headerBackTitle: backTitle,
    headerBackButtonDisplayMode: 'default',
  });
  expect(
    navigation.setOptions.mock.calls.every(
      ([next]) =>
        !Object.keys(next).some((key) => key.startsWith('headerBack')),
    ),
  ).toBe(true);
  // No subject has arrived, so the stack's empty title view remains installed.
  expect(options.title).toBe('');
  expect(typeof options.headerTitle).toBe('function');
});

test('Agencies keeps the Commonwealth agencies title in the page so it can wrap', async () => {
  await act(async () => {
    view = TestRenderer.create(<Agencies />);
  });
  const options = view!.root.findByType(RouteOptions).props.options;
  expect(options).toMatchObject({
    title: 'Commonwealth agencies',
    headerSearchBarOptions: { placement: 'stacked' },
  });
  // Sweep 2: the system large title cannot wrap, so the page draws its own.
  expect(options.headerLargeTitleEnabled).not.toBe(true);
  expect(options).not.toHaveProperty('headerTitle');
  const list = view!.root.findByType(MoneyList);
  expect(typeof list.props.onScroll).toBe('function');
  const heading = view!.root
    .findAllByType(Heading)
    .find((h) => h.props.testID === 'agencies-title')!;
  expect(heading.props).toMatchObject({
    level: 1,
    kind: 'page',
    children: 'Commonwealth agencies',
  });
  expect(view!.root.findAllByType(TitleAlias)).toHaveLength(0);
});

test('Votes keeps Filters before More, its named back button and its scrolling title', async () => {
  jest.mocked(loadDivisionHistory).mockResolvedValue({
    rows: [],
    loaded: 0,
    total: 0,
    failed: 0,
    asAt: '2026-11-10',
    stale: false,
    savedAt: 1,
    partial: false,
  });
  const { route, navigation } = navigationFor(
    'bills',
    'bill/[key]',
    'bill-text/[key]',
    'division-history',
  );
  const registration = billsScreens().find(
    (screen) => screen.props.name === 'division-history',
  )!;
  const options: Record<string, unknown> = registration.props.options({
    route,
    navigation,
  });
  expect(options).toMatchObject({
    headerBackTitle: 'Back',
    headerBackButtonDisplayMode: 'default',
    headerBackButtonMenuEnabled: true,
  });
  navigation.setOptions.mockImplementation((next) =>
    Object.assign(options, next),
  );
  await act(async () => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <DivisionHistory />
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  expect(options).toMatchObject({
    title: 'Votes in parliament',
    headerBackTitle: 'Back',
    headerBackButtonDisplayMode: 'default',
  });
  const items = (
    options.unstable_headerRightItems as () => NativeStackHeaderItem[]
  )();
  expect(items.map((item) => 'label' in item && item.label)).toEqual([
    'Filters',
    'More',
  ]);
  const filters = items[0] as Extract<
    NativeStackHeaderItem,
    { type: 'button' }
  >;
  expect(filters).toMatchObject({
    accessibilityLabel: 'Filters',
    disabled: false,
    identifier: 'division-history-filters',
  });
  act(() => filters.onPress?.());
  expect(router.push).toHaveBeenCalledWith(
    expect.objectContaining({
      pathname: '/filters/[list]',
      params: expect.objectContaining({ list: 'divisions' }),
    }),
  );
  expect(items[1]).toMatchObject({
    type: 'menu',
    accessibilityLabel: 'More for Votes in parliament',
    menu: {
      items: [
        expect.objectContaining({ label: 'Copy link' }),
        expect.objectContaining({ label: menuTitle('Open on opax.com.au') }),
      ],
    },
  });
  const inline = () => (options.headerTitle as () => React.ReactElement)();
  expect(inline().type).toBe(BarTitle);
  expect(inline().props.shown).toBe(false);
  expect(inline().props.backTitle).toBe('Back');
  const list = view!.root.findByType(SectionList);
  const heading = list.props.ListHeaderComponent.props.children[0];
  expect(heading.props.collapsable).toBe(false);
  const native = nativeMeasurements();
  heading.props.ref.current.measure = native.measure;
  act(() =>
    heading.props.onLayout({ nativeEvent: { layout: { y: 0, height: 60 } } }),
  );
  expect(native.measure).not.toHaveBeenCalled();
  expect(inline().props.shown).toBe(false);
  act(() =>
    list.props.onScroll({ nativeEvent: { contentOffset: { y: -44 } } }),
  );
  await native.answer(0, 140, 60);
  expect(inline().props.shown).toBe(false);
  act(() =>
    list.props.onScroll({ nativeEvent: { contentOffset: { y: -800 } } }),
  );
  // Window coordinates already include the native scroll, even though the
  // JS offset still looks like a negative resting inset.
  await native.answer(1, -20, 60);
  expect(inline().props.shown).toBe(true);
  expect(inline().props.backTitle).toBe('Back');
  act(() =>
    list.props.onScroll({ nativeEvent: { contentOffset: { y: 9000 } } }),
  );
  await native.answer(2, 140, 60);
  expect(inline().props.shown).toBe(false);
});

test('the NSW Members route reveals Senators from asynchronous window coordinates', async () => {
  jest.mocked(catalogs.directory).mockResolvedValue({
    electorates: {
      data: {
        electorates: [
          {
            electorate_id: mockParams.seat,
            slug: mockParams.seat,
            name: 'New South Wales',
            state_code: 'NSW',
            jurisdiction: 'federal',
            chamber: 'senate',
            representatives: [],
            detail_url: '/electorates/nsw.json',
            url: 'https://www.aph.gov.au/Senators_and_Members/Senators',
          },
        ],
      },
      stale: false,
    },
  } as never);
  jest
    .mocked(catalogs.electorateFor)
    .mockResolvedValue({ data: { terms: [] } } as never);
  const { route, navigation } = navigationFor('your-mp', 'members');
  const options: Record<string, unknown> = {};
  navigation.setOptions.mockImplementation((next) =>
    Object.assign(options, next),
  );
  await act(async () => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <HeaderHeightContext.Provider value={100}>
            <Members />
          </HeaderHeightContext.Provider>
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  const screen = view!.root.findByType(Screen);
  const heading = screen.props.children[0].props.children[0];
  const native = nativeMeasurements();
  heading.props.ref.current.measure = native.measure;
  const inline = () => (options.headerTitle as () => React.ReactElement)();
  expect(inline().props).toMatchObject({
    title: 'Senators',
    shown: false,
    backTitle: 'Your MP',
  });
  act(() => heading.props.onLayout(headingLayout));
  expect(native.measure).not.toHaveBeenCalled();
  act(() => screen.props.onScroll(10000));
  await native.answer(0, 120);
  expect(inline().props.shown).toBe(false);
  act(() => screen.props.onScroll(-1000));
  await native.answer(1, 10);
  expect(inline().props).toMatchObject({ title: 'Senators', shown: true });
  act(() => screen.props.onScroll(20000));
  await native.answer(2, 200);
  expect(inline().props.shown).toBe(false);
});

function scrollTitle(ref: React.RefObject<View | null> | null) {
  let hook!: ReturnType<typeof useTitleOnScroll>;
  const options: Record<string, unknown> = {};
  const setOptions = jest.fn((next) => Object.assign(options, next));
  function Probe() {
    hook = useTitleOnScroll(ref, 'Votes in parliament');
    return null;
  }
  act(() => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={{ setOptions } as never}>
        <HeaderHeightContext.Provider value={100}>
          <Probe />
        </HeaderHeightContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  return {
    hook: {
      onTitleLayout: (...args: Parameters<typeof hook.onTitleLayout>) =>
        hook.onTitleLayout(...args),
      onScroll: (...args: Parameters<typeof hook.onScroll>) =>
        hook.onScroll(...args),
      setAnchorBottom: (...args: Parameters<typeof hook.setAnchorBottom>) =>
        hook.setAnchorBottom(...args),
    },
    inline: () => (options.headerTitle as () => React.ReactElement)(),
    header: () => options.headerTitle,
    setOptions,
  };
}

const headingLayout = {
  nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 80 } },
} as never;

test('Screen.barTitle measures an anchored heading, including when it is inside a custom component', async () => {
  const native = nativeMeasurements();
  const { route, navigation } = navigationFor('index', 'person/[slug]');
  const options: Record<string, unknown> = {};
  navigation.setOptions.mockImplementation((next) =>
    Object.assign(options, next),
  );
  function ProfileName() {
    return (
      <TitleAnchor>
        <Heading level={1}>Anthony Albanese</Heading>
      </TitleAnchor>
    );
  }
  act(() => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={navigation as never}>
        <NavigationRouteContext.Provider value={route}>
          <HeaderHeightContext.Provider value={100}>
            <Screen barTitle="Anthony Albanese">
              <ProfileName />
            </Screen>
          </HeaderHeightContext.Provider>
        </NavigationRouteContext.Provider>
      </NavigationContext.Provider>,
    );
  });
  const anchor = view!.root.findByType(TitleAnchor).findByType(View);
  expect(anchor.props.collapsable).toBe(false);
  act(() => anchor.props.ref(native.node));
  const inline = () => (options.headerTitle as () => React.ReactElement)();
  expect(inline().props).toMatchObject({ shown: false, backTitle: 'Today' });
  expect(native.measure).not.toHaveBeenCalled();
  const scroll = (y: number) =>
    act(() =>
      view!.root
        .findByType(ScrollView)
        .props.onScroll({ nativeEvent: { contentOffset: { y } } }),
    );
  scroll(9000);
  await native.answer(0, 150);
  expect(inline().props.shown).toBe(false);
  scroll(-900);
  // The first half is under the bar; the bottom line remains visible.
  await native.answer(1, 50, 100);
  expect(inline().props.shown).toBe(true);
  scroll(9000);
  await native.answer(2, 150);
  expect(inline().props.shown).toBe(false);
});

test.each([
  [
    'Short title',
    90,
    200,
    { 'Short title': 80 },
    false,
    'Short title',
    'default',
  ],
  [
    'Whole subject',
    90,
    200,
    { 'Whole subject': 150 },
    false,
    'Whole subject',
    'minimal',
  ],
  [
    'Interactive Games Amendment Bill',
    90,
    200,
    {
      'Interactive Games Amendment Bill': 330,
      'Interactive Games Amendment…': 260,
      'Interactive Games…': 180,
    },
    false,
    'Interactive Games…',
    'minimal',
  ],
  [
    'A very long subject',
    40,
    80,
    { 'A very long subject': 200, 'A very long…': 120, 'A very…': 90 },
    false,
    null,
    'minimal',
  ],
  [
    'Alexandra Sample',
    40,
    80,
    { 'Alexandra Sample': 200, Sample: 70 },
    true,
    'Sample',
    'minimal',
  ],
  [
    'Alexandra Sample',
    40,
    60,
    { 'Alexandra Sample': 200, Sample: 70 },
    true,
    null,
    'minimal',
  ],
] as const)(
  'title-first retreat for %s',
  (title, named, minimal, widths, person, text, mode) => {
    expect(
      retreatBarTitle(
        title,
        named,
        minimal,
        (text) => (widths as Record<string, number>)[text],
        person,
      ),
    ).toMatchObject({ text, mode });
  },
);

test('cuts keep two words and people offer only their family name', () => {
  expect(barTitleCandidates('Interactive Games Amendment Bill')).toEqual([
    'Interactive Games Amendment Bill',
    'Interactive Games Amendment…',
    'Interactive Games…',
  ]);
  expect(barTitleCandidates('Alexandra Sample', true)).toEqual([
    'Alexandra Sample',
    'Sample',
  ]);
});

test.each([
  ['Alexandra Sample', true, { 'Alexandra Sample': 300, Sample: 70 }, 'Sample'],
  [
    'Interactive Games Amendment Bill',
    false,
    {
      'Interactive Games Amendment Bill': 330,
      'Interactive Games Amendment…': 280,
      'Interactive Games…': 180,
    },
    'Interactive Games…',
  ],
])(
  'native measurements retain the full VoiceOver title: %s',
  (title, person, widths, expected) => {
    const original = Dimensions.get('window');
    act(() =>
      Dimensions.set({ window: { ...original, width: 402, fontScale: 1 } }),
    );
    const navigation = { setOptions: jest.fn() };
    act(() => {
      view = TestRenderer.create(
        <NavigationContext.Provider value={navigation as never}>
          <BarTitle title={title} person={person} shown backTitle="Today" />
        </NavigationContext.Provider>,
      );
    });
    measureBarTitle(view!, widths);
    expect(view!.root.findByType(Animated.Text).props).toMatchObject({
      children: expected,
      accessibilityLabel: title,
      accessibilityElementsHidden: false,
    });
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      headerBackButtonDisplayMode: 'minimal',
    });
    act(() => Dimensions.set({ window: original }));
  },
);

test('iOS compares asynchronous window measurements without using the JS scroll offset', async () => {
  const native = nativeMeasurements();
  const { hook, inline, setOptions } = scrollTitle(native.ref);
  const restingTitle = setOptions.mock.calls.at(-1)![0]
    .headerTitle as () => React.ReactElement;
  setOptions.mockClear();
  act(() => hook.onTitleLayout(headingLayout));
  expect(native.measure).not.toHaveBeenCalled();
  expect(inline().props.shown).toBe(false);
  expect(setOptions).not.toHaveBeenCalled();

  act(() => hook.onScroll(5000));
  expect(inline().props.shown).toBe(false);
  await native.answer(0, 120);
  expect(inline().props.shown).toBe(false);
  expect(setOptions).not.toHaveBeenCalled();

  act(() => hook.onScroll(-900));
  await native.answer(1, 20);
  expect(inline().props.shown).toBe(true);
  expect(restingTitle().props.shown).toBe(false);
  expect(setOptions).toHaveBeenCalledTimes(1);

  act(() => hook.onScroll(-1000));
  await native.answer(2, -400);
  expect(native.measure).toHaveBeenCalledTimes(3);
  expect(setOptions).toHaveBeenCalledTimes(1);

  act(() => hook.onScroll(9000));
  await native.answer(3, 120);
  expect(inline().props.shown).toBe(false);
  expect(setOptions).toHaveBeenCalledTimes(2);
});

test('only the newest asynchronous measurement can change visibility', async () => {
  const native = nativeMeasurements();
  const { hook, inline } = scrollTitle(native.ref);
  act(() => {
    hook.onScroll(-100);
    hook.onScroll(-200);
  });
  expect(native.measure).toHaveBeenCalledTimes(2);
  await native.answer(1, 10);
  expect(inline().props.shown).toBe(true);
  await native.answer(0, 200);
  expect(inline().props.shown).toBe(true);

  act(() => {
    hook.onScroll(10000);
    hook.onScroll(-4000);
  });
  await native.answer(3, 200);
  expect(inline().props.shown).toBe(false);
  await native.answer(2, -400);
  expect(inline().props.shown).toBe(false);
});

test.each([
  [NaN, 80, 300],
  [Infinity, 80, 300],
  [20, NaN, 300],
  [20, Infinity, 300],
  [20, 0, 300],
  [20, -1, 300],
  [20, 80, NaN],
])(
  'invalid window measurement (%j, %j, %j) preserves visibility',
  async (pageY, height, width) => {
    const native = nativeMeasurements();
    const { hook, inline, setOptions } = scrollTitle(native.ref);
    setOptions.mockClear();
    act(() => hook.onScroll(5000));
    await native.answer(0, pageY, height, width);
    expect(inline().props.shown).toBe(false);
    expect(setOptions).not.toHaveBeenCalled();

    act(() => hook.onScroll(-500));
    await native.answer(1, 10);
    expect(inline().props.shown).toBe(true);
    setOptions.mockClear();
    act(() => hook.onScroll(9000));
    await native.answer(2, pageY, height, width);
    expect(inline().props.shown).toBe(true);
    expect(setOptions).not.toHaveBeenCalled();
  },
);

test.each([
  [61, true],
  [61.1, false],
])(
  'a mostly hidden heading has 1 pt tolerance at pageY %s',
  async (pageY, expected) => {
    const native = nativeMeasurements();
    const { hook, inline } = scrollTitle(native.ref);
    act(() => hook.onScroll(-1000));
    await native.answer(0, pageY);
    expect(inline().props.shown).toBe(expected);
  },
);

test('relayout mid-scroll keeps the shown title while a fresh window measurement is pending', async () => {
  const native = nativeMeasurements();
  const { hook, inline, setOptions } = scrollTitle(native.ref);
  act(() => hook.onScroll(-900));
  await native.answer(0, 10);
  expect(inline().props.shown).toBe(true);
  setOptions.mockClear();

  act(() => hook.onTitleLayout(headingLayout));
  expect(native.measure).toHaveBeenCalledTimes(2);
  expect(inline().props.shown).toBe(true);
  expect(setOptions).not.toHaveBeenCalled();
  await native.answer(1, -20);
  expect(inline().props.shown).toBe(true);
  expect(setOptions).not.toHaveBeenCalled();

  act(() => hook.onTitleLayout(headingLayout));
  expect(inline().props.shown).toBe(true);
  await native.answer(2, 200);
  expect(inline().props.shown).toBe(false);
});

test('a virtualised heading keeps its revealed title and invalidates the old node’s response', async () => {
  const native = nativeMeasurements();
  const { hook, inline } = scrollTitle(native.ref);
  act(() => hook.onScroll(-1000));
  await native.answer(0, 10);
  expect(inline().props.shown).toBe(true);

  act(() => hook.onScroll(9000));
  native.ref.current = null;
  act(() => hook.onScroll(-2000));
  await native.answer(1, 200);
  expect(inline().props.shown).toBe(true);

  const replacement = nativeMeasurements();
  native.ref.current = replacement.node;
  act(() => hook.onTitleLayout(headingLayout));
  await replacement.answer(0, 200);
  expect(inline().props.shown).toBe(false);
});

test('a replaced heading cannot block later measurements, even if its old request never answers', async () => {
  const native = nativeMeasurements();
  const { hook, inline } = scrollTitle(native.ref);
  act(() => hook.onScroll(-100));
  const replacement = nativeMeasurements();
  native.ref.current = replacement.node;
  act(() => hook.onTitleLayout(headingLayout));
  expect(replacement.measure).toHaveBeenCalledTimes(1);
  await replacement.answer(0, 10);
  expect(inline().props.shown).toBe(true);
  await native.answer(0, 200);
  expect(inline().props.shown).toBe(true);
  act(() => hook.onScroll(5000));
  await replacement.answer(1, 200);
  expect(inline().props.shown).toBe(false);
});

test('an unmounted heading cannot install a late title', async () => {
  const native = nativeMeasurements();
  const { hook, setOptions } = scrollTitle(native.ref);
  act(() => hook.onScroll(-1000));
  act(() => view!.unmount());
  view = undefined;
  setOptions.mockClear();
  await native.answer(0, 10);
  expect(setOptions).not.toHaveBeenCalled();
});

test('Screen-provided content anchors keep the baseline threshold', () => {
  const { hook, inline } = scrollTitle(null);
  act(() => hook.setAnchorBottom(200));
  act(() => hook.onScroll(99));
  expect(inline().props.shown).toBe(false);
  act(() => hook.onScroll(101));
  expect(inline().props.shown).toBe(true);
  act(() => hook.onScroll(0));
  expect(inline().props.shown).toBe(false);
});

test('Android pushed bars keep a small title visible across scroll positions', async () => {
  const original = Platform.OS;
  try {
    Platform.OS = 'android';
    const native = nativeMeasurements();
    const { hook, header } = scrollTitle(native.ref);
    act(() => hook.onTitleLayout(headingLayout));
    expect(native.measure).toHaveBeenCalledTimes(1);
    await native.answer(0, 200);
    act(() => hook.onScroll(179));
    expect(header()).toBe('Votes in parliament');
    act(() => hook.onScroll(181));
    expect(header()).toBe('Votes in parliament');
    act(() => hook.onScroll(0));
    expect(header()).toBe('Votes in parliament');
    act(() => view!.unmount());
    view = undefined;
  } finally {
    Platform.OS = original;
  }
});

test('Android Screen.barTitle stays visible while its content anchor scrolls', () => {
  const original = Platform.OS;
  Platform.OS = 'android';
  const options: Record<string, unknown> = {};
  const navigation = {
    setOptions: (next: object) => Object.assign(options, next),
    isFocused: () => true,
    addListener: () => () => {},
  };
  try {
    act(() => {
      view = TestRenderer.create(
        <NavigationContext.Provider value={navigation as never}>
          <HeaderHeightContext.Provider value={100}>
            <Screen barTitle="Members">
              <Heading level={1}>Members</Heading>
            </Screen>
          </HeaderHeightContext.Provider>
        </NavigationContext.Provider>,
      );
    });
    const anchor = view!.root.findByType(TitleAnchor).findByType(View);
    act(() => {
      anchor.props.ref({
        measureLayout: (
          _parent: unknown,
          done: (...values: number[]) => void,
        ) => done(0, 160, 300, 80),
      });
      anchor.props.onLayout(headingLayout);
    });
    expect(options.headerTitle).toBe('Members');
    const scroll = (y: number) =>
      act(() =>
        view!.root
          .findByType(ScrollView)
          .props.onScroll({ nativeEvent: { contentOffset: { y } } }),
      );
    scroll(155);
    expect(options.headerTitle).toBe('Members');
    scroll(157);
    expect(options.headerTitle).toBe('Members');
    scroll(0);
    expect(options.headerTitle).toBe('Members');
    act(() => view!.unmount());
    view = undefined;
  } finally {
    Platform.OS = original;
  }
});

test.each([
  [402, 1, 266],
  [402, 2, 146],
  [402, 3, 26],
  [375, 1, 239],
  [375, 2, 119],
  [1024, 1, 512],
])(
  'existing bar widths stay unchanged at %i pt with %i items',
  (width, trailing, expected) => {
    expect(barTitleWidth(width, trailing)).toBe(expected);
    expect(barTitleWidth(width, trailing, undefined)).toBe(expected);
    expect(barTitleWidth(width, trailing, undefined, undefined)).toBe(expected);
  },
);

test('named back space uses the supplied native font advance', () => {
  expect(barTitleWidth(402, 2, undefined, 'Subject', 40)).toBe(138);
  expect(barTitleWidth(402, 2, undefined, 'Subject', 90)).toBe(88);
  expect(barTitleWidth(402, 2, undefined, '')).toBe(206);
});

test('the Version pill is measured independently of the back name', () => {
  expect(barTitleWidth(402, 2, 164, 'Bills', 36)).toBe(82);
  expect(barTitleWidth(200, 2, 164, 'Bills', 36)).toBe(0);
  expect(barTitleWidth(1024, 2, 164, 'Bills', 36)).toBe(512);
});

test.each([
  [
    'Short subject',
    false,
    { 'Short subject': 100 },
    'Short subject',
    'default',
  ],
  [
    'Whole subject',
    false,
    { 'Whole subject': 170 },
    'Whole subject',
    'minimal',
  ],
  [
    'Long subject with clause',
    false,
    {
      'Long subject with clause': 300,
      'Long subject with…': 260,
      'Long subject…': 180,
    },
    'Long subject…',
    'minimal',
  ],
  [
    'First Second Third',
    false,
    { 'First Second Third': 400, 'First Second…': 300 },
    null,
    'minimal',
  ],
  [
    'Alexandra Sample',
    true,
    { 'Alexandra Sample': 300, Sample: 70 },
    'Sample',
    'minimal',
  ],
] as const)(
  'native title retreat installs the back mode for %s',
  (title, person, widths, expected, mode) => {
    const original = Dimensions.get('window');
    act(() =>
      Dimensions.set({ window: { ...original, width: 402, fontScale: 1 } }),
    );
    const navigation = { setOptions: jest.fn() };
    act(() => {
      view = TestRenderer.create(
        <NavigationContext.Provider value={navigation as never}>
          <BarTitle title={title} person={person} shown backTitle="Today" />
        </NavigationContext.Provider>,
      );
    });
    measureBarTitle(view!, { Today: 35, ...widths });
    const text = view!.root.findByType(Animated.Text);
    expect(text.props.accessibilityLabel).toBe(title);
    expect(text.props.accessibilityElementsHidden).toBe(expected === null);
    if (expected) expect(text.props.children).toBe(expected);
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      headerBackButtonDisplayMode: mode,
    });
    act(() =>
      view!.update(
        <NavigationContext.Provider value={navigation as never}>
          <BarTitle
            title={title}
            person={person}
            shown={false}
            backTitle="Today"
          />
        </NavigationContext.Provider>,
      ),
    );
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      headerBackButtonDisplayMode: 'default',
    });
    act(() => Dimensions.set({ window: original }));
  },
);

// Beside the collapsed back button on iOS 26 the title view, as wide as its
// text, sits at the leading end of the span between the bar groups (72 pt in,
// to 274 on a 402 pt phone), so a short title is well left of the bar's
// centre line. The shift is worked out from those figures, with no measuring.
describe('a title beside the collapsed back button is moved onto the bar’s centre line on iOS 26', () => {
  let version$: jest.SpyInstance;
  const render = (
    text: number,
    {
      version = '26.3',
      shown = true,
      trailingWidth,
      fontScale = 1,
      back = 'Today',
      backWidth,
    }: {
      version?: string;
      shown?: boolean;
      trailingWidth?: number;
      fontScale?: number;
      back?: string;
      backWidth?: number;
    } = {},
  ) => {
    const original = Dimensions.get('window');
    act(() =>
      Dimensions.set({ window: { ...original, width: 402, fontScale } }),
    );
    version$ = jest
      .spyOn(Platform, 'Version', 'get')
      .mockReturnValue(version as never);
    const element = (visible: boolean) => (
      <NavigationContext.Provider value={{ setOptions: jest.fn() } as never}>
        <BarTitle
          title="Anthony Albanese"
          person
          shown={visible}
          backTitle={back}
          trailingWidth={trailingWidth}
        />
      </NavigationContext.Provider>
    );
    act(() => {
      view = TestRenderer.create(element(shown));
    });
    measureBarTitle(view!, {
      'Anthony Albanese': text,
      ...(backWidth ? { [back]: backWidth } : {}),
    });
    const box = () =>
      view!.root.findByType(Animated.Text).parent!.props as {
        pointerEvents?: string;
        style: object;
      };
    const shift = () =>
      StyleSheet.flatten(box().style).transform?.[0]?.translateX as
        | number
        | undefined;
    return {
      shift,
      box,
      hide: () => act(() => view!.update(element(false))),
      done: () => {
        act(() => view!.unmount());
        version$.mockRestore();
        act(() => Dimensions.set({ window: original }));
      },
    };
  };

  test('a title just too wide to sit beside the back name moves onto the centre line', () => {
    const t = render(144);
    // 201 - (72 + 144 / 2) = 57 would centre it; 4 pt are kept spare before
    // Share's reserve (274), so its edge stops at 270.
    expect(t.shift()).toBe(54);
    t.done();
  });

  test('a title never moves under Share', () => {
    // A wide one moves only as far as keeps its edge at 274.
    const wide = render(170);
    expect(wide.shift()).toBe(28);
    wide.done();
    // One that fills the span has nowhere to go.
    const full = render(206);
    expect(full.shift()).toBeUndefined();
    full.done();
  });

  // Above Large the view hugs the text as drawn, wider than the Large-size
  // probes measure it. The shift must use the drawn width.
  test('xxxLarge: a 120 pt title drawn wider stays clear of Share', () => {
    const t = render(120, {
      fontScale: 1.353,
      back: 'Votes in parliament',
      backWidth: 160,
    });
    const drawn = Math.min(
      StyleSheet.flatten(t.box().style).maxWidth as number,
      120 * 1.353,
    );
    const shift = t.shift() ?? 0;
    expect(shift).toBeGreaterThan(0);
    // The items are larger above Large (the pill starts at 272 on the
    // device): the drawn text ends short of their larger reserve, 262, by
    // the spare.
    expect(72 + drawn + shift).toBeLessThanOrEqual(258);
    t.done();
  });

  test('AX3: an 85 pt name drawn wider is centred, not pushed right of centre', () => {
    const t = render(85, {
      fontScale: 2.353,
      back: 'Votes in parliament',
      backWidth: 160,
    });
    const drawn = Math.min(
      StyleSheet.flatten(t.box().style).maxWidth as number,
      85 * (23 / 17),
    );
    const shift = t.shift() ?? 0;
    expect(shift).toBeGreaterThan(0);
    // Its centre is not right of the bar's (201), and its edge is short of
    // the larger items' reserve (402 - 16 - 116 - 8 = 262) by the spare.
    expect(72 + drawn / 2 + shift).toBeLessThanOrEqual(201);
    expect(72 + drawn + shift).toBeLessThanOrEqual(258);
    t.done();
  });

  test('18.4 centres a fitting title itself: no shift', () => {
    const t = render(144, { version: '18.4' });
    expect(t.shift()).toBeUndefined();
    t.done();
  });

  test('the Duo’s rail has no items on the bar: no shift', () => {
    const t = render(144, { trailingWidth: 0 });
    expect(t.shift()).toBeUndefined();
    t.done();
  });

  test('the title view takes no touches, and the shift goes as it hides', () => {
    const t = render(144);
    expect(t.box().pointerEvents).toBe('none');
    t.hide();
    expect(t.shift()).toBeUndefined();
    t.done();
  });

  test('a long back label that cannot fit beside the title collapses it, and the title stays inside the span', () => {
    const original = Dimensions.get('window');
    act(() =>
      Dimensions.set({ window: { ...original, width: 402, fontScale: 1 } }),
    );
    const spy = jest
      .spyOn(Platform, 'Version', 'get')
      .mockReturnValue('26.3' as never);
    const setOptions = jest.fn();
    act(() => {
      view = TestRenderer.create(
        <NavigationContext.Provider value={{ setOptions } as never}>
          <BarTitle title="A to Z glossary" backTitle="How Parliament works" />
        </NavigationContext.Provider>,
      );
    });
    act(() =>
      view!.update(
        <NavigationContext.Provider value={{ setOptions } as never}>
          <BarTitle
            title="A to Z glossary"
            backTitle="How Parliament works"
            shown
          />
        </NavigationContext.Provider>,
      ),
    );
    // The back label (230 pt) leaves no room beside the title (100 pt).
    measureBarTitle(view!, {
      'A to Z glossary': 100,
      'How Parliament works': 230,
    });
    const text = view!.root.findByType(Animated.Text);
    const box = text.parent!.props as { style: object };
    const x = StyleSheet.flatten(box.style).transform?.[0]?.translateX as
      | number
      | undefined;
    // It retreats to the collapsed back button. A title this short fits on
    // the bar's centre line with room to spare, where UIKit sets it itself:
    // it is not moved as well. Moved, it ran under Share (the electorate
    // page reached from a profile, "Gray" beside the button, build 83).
    expect(setOptions).toHaveBeenLastCalledWith({
      headerBackButtonDisplayMode: 'minimal',
    });
    expect(x).toBeUndefined();
    // The same answer from the figures alone, and with one item too.
    expect(barTitleShift({ active: true, width: 402, text: 100 })).toBe(0);
    expect(
      barTitleShift({ active: true, width: 402, text: 100, trailing: 1 }),
    ).toBe(0);
    act(() => view!.unmount());
    spy.mockRestore();
    act(() => Dimensions.set({ window: original }));
  });

  test('a title UIKit centres itself is not moved; one too wide for the centre line is', () => {
    const shift = (text: number, more: object = {}) =>
      barTitleShift({ active: true, width: 402, text, ...more });
    // "Grayndler", 80 pt, beside Share and More: centred, its edge at 241,
    // 41 pt short of the items (282). Not moved.
    expect(shift(80)).toBe(0);
    // The line is the largest gap known to be at the leading end, 12 pt:
    // a 137 pt title has 12.5 pt and is left alone, a 138 pt one has 12
    // and moves, as the 143 pt name (9.5 pt, device capture) does.
    expect(shift(137)).toBe(0);
    expect(shift(138)).toBe(60);
    expect(shift(143)).toBe(55);
    // One item on the bar leaves more room: a 137 pt title is centred.
    expect(shift(137, { trailing: 1 })).toBe(0);
    // Larger items (above Large) leave less. At AX3 an 85 pt name is drawn
    // at 114 pt, 12 pt short of them: at the leading end, so it moves, onto
    // the centre line exactly (72 + 57 + 72 = 201).
    expect(shift(114, { growth: 6 })).toBe(72);
    expect(shift(113, { growth: 6 })).toBe(0);
    // A title that is moved starts at the leading end (72) and never ends
    // past the items' reserve (274); its centre never passes the bar's.
    let moved = 0;
    for (let text = 60; text <= 220; text += 1) {
      const by = shift(text);
      if (!by) continue;
      moved += 1;
      expect(72 + text + by).toBeLessThanOrEqual(274);
      expect(72 + text / 2 + by).toBeLessThanOrEqual(201);
    }
    // Every width from 138 to the one that fills the span moves: 138..197.
    expect(moved).toBe(60);
  });

  test('a screen with no items on the bar (the glossary) gets no shift', () => {
    expect(
      barTitleShift({ active: true, width: 402, text: 100, trailing: 0 }),
    ).toBe(0);
  });

  test('larger text: the items grow, and the shift follows the same figures', () => {
    // Share and More grow by 6 pt each: reserve 116, the span ends at 262.
    expect(
      barTitleShift({ active: true, width: 402, text: 143, growth: 6 }),
    ).toBe(43);
    expect(barTitleShift({ active: false, width: 402, text: 143 })).toBe(0);
    expect(barTitleShift({ active: true, width: 402, text: undefined })).toBe(
      0,
    );
  });
});

test('xxxLarge: a 205 pt title is shortened, not run under Share’s larger pill', () => {
  const original = Dimensions.get('window');
  act(() =>
    Dimensions.set({ window: { ...original, width: 402, fontScale: 1.353 } }),
  );
  const title = 'Interactive Games Amendment Bill';
  act(() => {
    view = TestRenderer.create(
      <NavigationContext.Provider value={{ setOptions: jest.fn() } as never}>
        <BarTitle title={title} shown backTitle="Today" />
      </NavigationContext.Provider>,
    );
  });
  // Share and More are larger above Large: the span beside the collapsed
  // back button is 194 pt (402 - 68 - 16 - 116 - 8), not 206.
  measureBarTitle(view!, {
    [title]: 205,
    'Interactive Games Amendment…': 180,
    'Interactive Games…': 120,
  });
  expect(view!.root.findByType(Animated.Text).props).toMatchObject({
    children: 'Interactive Games Amendment…',
    accessibilityLabel: title,
  });
  act(() => view!.unmount());
  act(() => Dimensions.set({ window: original }));
});
