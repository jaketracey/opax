import { act, useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Platform, ScrollView, Text, View } from 'react-native';
import TestRenderer, { type ReactTestRendererJSON } from 'react-test-renderer';
import {
  HeaderHeightContext,
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import { DescriptorsContext } from 'expo-router/build/fork/native-stack/descriptors-context';
import { ScrollViewMarker } from 'react-native-screens/experimental';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  resetAdaptiveDeviceForTests,
  setWindowTraitsOverride,
  type WindowTraits,
} from '../src/design/adaptive';
import { BarFade } from '../src/design/bar-fade';
import { ClearBarRest, Screen } from '../src/design/layout';
import { Heading } from '../src/design/text';
import { useRailRootReselect } from '../src/navigation/useRailRootReselect';
import { scrollBarsLayout } from '../src/navigation/scroll-bars';

/**
 * Every tab keeps its content scroll view discoverable for native edge
 * effects and tab reselect, regardless of which side the rail occupies.
 * The simulator cannot unfold the Duo, so its inner display is staged here:
 * 951 by 669 with the rail, 669 by 951 without one, beside the outer display
 * and a standard phone. iPad runs the `pad` rule, fixed when the modules
 * load: tests/title-pin-pad.test.tsx.
 */

let mockEdge: 'unspecified' | 'leading' | 'trailing' = 'unspecified';
jest.mock('../modules/opax-root-bar', () => ({
  RootBar: null,
  useVerticalBarEdge: () => mockEdge,
}));
jest.mock('../modules/opax-duo', () => ({
  OpaxDuo: null,
  ReservedRegionView: null,
}));

const version = Object.getOwnPropertyDescriptor(Platform, 'Version')!;
const mounted: TestRenderer.ReactTestRenderer[] = [];

function render(children: ReactNode) {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(<>{children}</>);
  });
  mounted.push(tree);
  return tree;
}

beforeEach(() => {
  mockEdge = 'unspecified';
  jest.replaceProperty(Platform, 'OS', 'ios');
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 27 });
  act(() => {
    setWindowTraitsOverride(null);
    resetAdaptiveDeviceForTests();
  });
});
afterEach(() => {
  act(() => mounted.splice(0).forEach((tree) => tree.unmount()));
  Object.defineProperty(Platform, 'Version', version);
  jest.restoreAllMocks();
  act(() => {
    setWindowTraitsOverride(null);
    resetAdaptiveDeviceForTests();
  });
});

/** The host views at the top of a rendered tree, in native order. */
function hosts(tree: TestRenderer.ReactTestRenderer): ReactTestRendererJSON[] {
  const json = tree.toJSON();
  return json === null ? [] : Array.isArray(json) ? json : [json];
}

/**
 * UIKit's search for the scroll view a bar follows: the first view, then
 * that view's first child, and so on down.
 */
function firstDescendantScroll(
  node: ReactTestRendererJSON | undefined,
): ReactTestRendererJSON | null {
  let at: ReactTestRendererJSON | string | undefined = node;
  while (at && typeof at !== 'string') {
    if (at.type === 'RCTScrollView') return at;
    at = at.children?.[0];
  }
  return null;
}

const page = (testID = 'page') => (
  <ScrollView testID={testID}>
    <Text>Rows</Text>
  </ScrollView>
);
const layout = (options: object, children = page()) =>
  scrollBarsLayout({ options, children } as never);

describe('the tab stacks’ screen layout', () => {
  test.each([
    ['a tab root', 'trailing', {}],
    ['a tab root', 'leading', {}],
    ['a pushed page', 'trailing', { presentation: 'card' }],
    ['a pushed page', 'leading', { headerTransparent: true }],
  ] as const)(
    '%s beside a %s bar keeps the scroll view first',
    (_what, edge, options) => {
      mockEdge = edge;
      const top = hosts(render(layout(options)));
      expect(top).toHaveLength(1);
      expect(firstDescendantScroll(top[0])!.props.testID).toBe('page');
    },
  );

  test('with the bar at the bottom or top (iPhone, iPad, the Duo opened in portrait) nothing is added: UIKit still finds the scroll view, for the large title’s collapse', () => {
    const tree = render(layout({}));
    const top = hosts(tree);
    expect(top).toHaveLength(1);
    expect(firstDescendantScroll(top[0])!.props.testID).toBe('page');
    expect(tree.root.findAllByProps({ testID: 'title-pin' })).toHaveLength(0);
  });

  test.each([
    'modal',
    'formSheet',
    'pageSheet',
    'fullScreenModal',
    'transparentModal',
    'containedModal',
  ])(
    'a %s in the stack is left alone beside a vertical bar: its scroll view drives its detents',
    (presentation) => {
      mockEdge = 'trailing';
      const top = hosts(render(layout({ presentation })));
      expect(top).toHaveLength(1);
      expect(firstDescendantScroll(top[0])!.props.testID).toBe('page');
    },
  );

  test('Android has no vertical bar and gets nothing', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockEdge = 'trailing';
    const top = hosts(render(layout({})));
    expect(top).toHaveLength(1);
    expect(top[0]!.type).toBe('RCTScrollView');
  });

  test('folding and unfolding preserves a mounted page, which is not mounted again', () => {
    let mounts = 0;
    function Page() {
      const [rows] = useState(() => 3);
      useEffect(() => {
        mounts += 1;
      }, []);
      return (
        <ScrollView testID="page">
          <Text>{rows}</Text>
        </ScrollView>
      );
    }
    const element = <Page />;
    const tree = render(layout({}, element));
    expect(hosts(tree)).toHaveLength(1);
    // Closed: the rail is on the trailing side.
    mockEdge = 'trailing';
    act(() => tree.update(layout({}, element)));
    expect(hosts(tree).map((host) => host.props.testID)).toEqual(['page']);
    // Opened in portrait: the bar is at the bottom again.
    mockEdge = 'unspecified';
    act(() => tree.update(layout({}, element)));
    expect(hosts(tree).map((host) => host.props.testID)).toEqual(['page']);
    expect(mounts).toBe(1);
  });
});

const rootRoute = { key: 'today-root', name: 'index' };
const pushedRoute = { key: 'bill-1', name: 'bill/[key]', params: {} };
const HEADER = 82;
const STACK_KEY = 'stack-today';

/** A tab's stack around one page: the root, or a page pushed on it. */
function Stack({
  pushed,
  tabs,
  children,
}: {
  pushed: boolean;
  /** The tab navigator above the stack, for the reselect tests. */
  tabs?: object;
  children: ReactNode;
}) {
  const route = pushed ? pushedRoute : rootRoute;
  const [descriptors, setDescriptors] = useState<
    Record<string, { options: Record<string, unknown> }>
  >({ [route.key]: { options: { headerTransparent: true } } });
  const [navigation] = useState(() => ({
    setOptions: (options: Record<string, unknown>) =>
      setDescriptors((old) => ({
        ...old,
        [route.key]: { options: { ...old[route.key]!.options, ...options } },
      })),
    getState: () => ({
      key: STACK_KEY,
      index: pushed ? 1 : 0,
      routes: pushed ? [rootRoute, pushedRoute] : [rootRoute],
      routeNames: ['index', 'bill/[key]', 'explore/[tool]', 'person/[slug]'],
    }),
    isFocused: () => true,
    addListener: () => () => {},
    getParent: () => tabs,
  }));
  return (
    <NavigationContext.Provider value={navigation as never}>
      <NavigationRouteContext.Provider value={route as never}>
        <DescriptorsContext.Provider value={descriptors as never}>
          <SafeAreaInsetsContext.Provider
            value={{ top: 24, right: 0, bottom: 0, left: 0 }}
          >
            <HeaderHeightContext.Provider value={HEADER}>
              {children}
            </HeaderHeightContext.Provider>
          </SafeAreaInsetsContext.Provider>
        </DescriptorsContext.Provider>
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>
  );
}

const regular: WindowTraits = {
  horizontal: 'regular',
  vertical: 'regular',
  foldable: true,
};
interface Pose {
  name: string;
  window: { width: number; height: number };
  traits: WindowTraits | null;
  edge: typeof mockEdge;
}
const poses: Pose[] = [
  {
    name: 'the Duo closed (466 by 678, rail)',
    window: { width: 466, height: 678 },
    traits: {
      horizontal: 'compact',
      vertical: 'regular',
      foldable: true,
      verticalBars: true,
    },
    edge: 'trailing',
  },
  {
    name: 'the Duo opened in landscape (951 by 669, rail)',
    window: { width: 951, height: 669 },
    traits: { ...regular, verticalBars: true },
    edge: 'trailing',
  },
  {
    name: 'the Duo opened in portrait (669 by 951)',
    window: { width: 669, height: 951 },
    traits: regular,
    edge: 'unspecified',
  },
  {
    name: 'a standard phone (402 by 874)',
    window: { width: 402, height: 874 },
    traits: null,
    edge: 'unspecified',
  },
];
function pose(p: Pose) {
  mockEdge = p.edge;
  act(() => {
    const size = { ...p.window, scale: 3, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
    setWindowTraitsOverride(p.traits);
  });
}

const fades = (tree: TestRenderer.ReactTestRenderer) =>
  tree.root.findAllByType(BarFade);

describe('the first offset on a pushed Duo page', () => {
  function open(top: number) {
    pose(poses[0]!);
    const tree = render(
      <Stack pushed>
        <SafeAreaInsetsContext.Provider
          value={{ top, right: 0, bottom: 0, left: 0 }}
        >
          <Screen testID="page" barTitle="Member">
            <Heading level={1}>Member</Heading>
          </Screen>
        </SafeAreaInsetsContext.Provider>
      </Stack>,
    );
    const scroll = () => tree.root.findByType(ScrollView).props;
    const at = (y: number) =>
      act(() => scroll().onScroll({ nativeEvent: { contentOffset: { y } } }));
    return { scroll, at };
  }

  test.each(['profile', 'reader'])(
    'a new %s owns a clear top edge until the reader scrolls',
    (kind) => {
      pose(poses[0]!);
      const onScroll = jest.fn();
      const tree = render(
        <Stack pushed>
          <SafeAreaInsetsContext.Provider
            value={{ top: 24, right: 84, bottom: 34, left: 0 }}
          >
            {kind === 'profile' ? (
              <Screen testID="page" barTitle="Member">
                <Heading level={1}>Member</Heading>
              </Screen>
            ) : (
              <ClearBarRest rest={false} titleInContent>
                <ScrollView onScroll={onScroll}>
                  <Text>Speech</Text>
                </ScrollView>
              </ClearBarRest>
            )}
          </SafeAreaInsetsContext.Provider>
        </Stack>,
      );
      const marker = () => tree.root.findByType(ScrollViewMarker);
      const scroll = marker().findByType(ScrollView);
      const at = (y: number) =>
        act(() =>
          scroll.props.onScroll({ nativeEvent: { contentOffset: { y } } }),
        );
      expect(scroll.props.contentInset).toEqual({ top: 24, bottom: 34 });
      expect(marker().props.scrollEdgeEffects.top).toBe('hidden');
      at(70);
      expect(marker().props.scrollEdgeEffects).toMatchObject({
        top: 'soft',
        bottom: 'hidden',
      });
      at(-24);
      expect(marker().props.scrollEdgeEffects.top).toBe('hidden');
      expect(marker().findByType(ScrollView)).toBe(scroll);
      if (kind === 'reader') expect(onScroll).toHaveBeenCalledTimes(2);
    },
  );

  test('unfolding a scrolled profile keeps its original scroll view', () => {
    pose(poses[0]!);
    const page = () => (
      <Stack pushed>
        <Screen testID="page" barTitle="Member">
          <Heading level={1}>Member</Heading>
        </Screen>
      </Stack>
    );
    const tree = render(page());
    const scroll = tree.root.findByType(ScrollView);
    act(() =>
      scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 300 } } }),
    );
    pose(poses[2]!);
    act(() => tree.update(page()));
    expect(tree.root.findByType(ScrollView)).toBe(scroll);
    expect(scroll.props.contentInsetAdjustmentBehavior).toBe('automatic');
    pose(poses[0]!);
    act(() => tree.update(page()));
    expect(tree.root.findByType(ScrollView)).toBe(scroll);
  });

  test.each([0, 24])(
    'the Duo safe area survives a late change from 44 to 82 pt (%i)',
    (top) => {
      pose(poses[0]!);
      const detail = (height: number) => (
        <Stack pushed>
          <SafeAreaInsetsContext.Provider
            value={{ top, right: 84, bottom: 34, left: 0 }}
          >
            <HeaderHeightContext.Provider value={height}>
              <Screen testID="page" titleInContent>
                <Heading level={1}>Bill</Heading>
              </Screen>
            </HeaderHeightContext.Provider>
          </SafeAreaInsetsContext.Provider>
        </Stack>
      );
      const tree = render(detail(44));
      const props = () => tree.root.findByType(ScrollView).props;
      const check = () => {
        expect(props().contentInsetAdjustmentBehavior).toBe('never');
        expect(props().contentInset).toEqual({ top, bottom: 34 });
      };
      check();
      act(() => tree.update(detail(HEADER)));
      check();
    },
  );

  test.each([0, 24])(
    'a late 44 pt shift leaves the portrait at the safe top (%i)',
    (top) => {
      const { scroll, at } = open(top);
      at(-top);
      at(44 - top);
      expect(scroll().contentOffset?.y).toBeCloseTo(-top, 1);
    },
  );
  test('a small drag under the same header remains a reader scroll', () => {
    const { scroll, at } = open(0);
    act(() => scroll().onScrollBeginDrag());
    at(44);
    expect(scroll().contentOffset).toBeUndefined();
  });
  test('a jump to a section stays put', () => {
    const { scroll, at } = open(0);
    at(350);
    expect(scroll().contentOffset).toBeUndefined();
  });
});

describe.each(poses.map((p) => [p.name, p] as const))('%s', (_name, p) => {
  test.each([
    ['built in', { barTitle: 'Member' }],
    ['provided by the page', { titleInContent: true }],
  ] as const)(
    'a pushed heading (%s) uses just the top safe area on the rail',
    (_, props) => {
      pose(p);
      const tree = render(
        <Stack pushed>
          {layout(
            {},
            <Screen testID="page" {...props}>
              <Heading level={1}>Member</Heading>
            </Screen>,
          )}
        </Stack>,
      );
      const scroll = firstDescendantScroll(hosts(tree)[0])!;
      const rail = p.edge !== 'unspecified';
      const markers = tree.root.findAllByType(ScrollViewMarker);
      expect(markers).toHaveLength(p.traits ? 1 : 0);
      expect(markers[0]?.props.scrollEdgeEffects.top).toBe(
        rail ? 'hidden' : undefined,
      );
      expect(scroll.props.contentInsetAdjustmentBehavior).toBe(
        rail ? 'never' : 'automatic',
      );
      expect(scroll.props.contentInset?.top).toBe(rail ? 24 : undefined);
      expect(fades(tree)[0]!.props.restTop).toBe(rail ? 24 : undefined);
    },
  );
  test.each([
    ['a tab root', false],
    ['a pushed page', true],
  ] as const)(
    '%s built on Screen: its title is pinned on the rail and the page fades under it',
    (_what, pushed) => {
      pose(p);
      const tree = render(
        <Stack pushed={pushed}>
          {layout(
            {},
            <Screen testID="page">
              <Heading level={1}>A page</Heading>
              <View>
                <Text>Rows</Text>
              </View>
            </Screen>,
          )}
        </Stack>,
      );
      const top = hosts(tree);
      expect(firstDescendantScroll(top[0])).not.toBeNull();
      const fade = fades(tree);
      expect(fade).toHaveLength(1);
      expect(fade[0]!.props.cover).toBeUndefined();
    },
  );

  test('a pushed page with its own list (ClearBarRest): pinned on the rail, with the fade', () => {
    pose(p);
    const tree = render(
      <Stack pushed>
        {layout(
          {},
          <ClearBarRest ground="paper">
            <ScrollView testID="page">
              <Text>Rows</Text>
            </ScrollView>
          </ClearBarRest>,
        )}
      </Stack>,
    );
    const top = hosts(tree);
    expect(firstDescendantScroll(top[0])).not.toBeNull();
    const fade = fades(tree);
    expect(fade).toHaveLength(1);
    expect(fade[0]!.props.cover).toBeUndefined();
  });
});

describe('a tab pressed again beside a vertical bar', () => {
  /**
   * The stack's parent: its own tab's screen, whose listeners hear presses
   * on that tab alone. `focused` is whether that tab is the selected one.
   */
  function tabsWith(focused: boolean) {
    const listeners: ((event: object) => void)[] = [];
    return {
      listeners,
      getState: () => ({ type: 'tab' }),
      isFocused: () => focused,
      addListener: (name: string, listener: (event: object) => void) => {
        if (name === 'tabPress') listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
    };
  }
  const press = (tabs: ReturnType<typeof tabsWith>, event: object) =>
    act(() => {
      tabs.listeners.forEach((listener) => listener(event));
      jest.runOnlyPendingTimers();
    });
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function Root({ onReselect }: { onReselect: () => void }) {
    useRailRootReselect(onReselect);
    return null;
  }

  test.each([
    [
      'its tab pressed while selected, nothing pushed',
      'trailing',
      true,
      false,
      {},
      1,
    ],
    ['the leading rail', 'leading', true, false, {}, 1],
    [
      'its tab pressed from another tab (a switch)',
      'trailing',
      false,
      false,
      {},
      0,
    ],
    [
      'a page pushed over the root (the press pops it)',
      'trailing',
      true,
      true,
      {},
      0,
    ],
    [
      'a press the system prevented',
      'trailing',
      true,
      false,
      { isPrevented: true },
      0,
    ],
  ] as const)('%s', (_what, edge, focused, pushed, data, calls) => {
    mockEdge = edge;
    const tabs = tabsWith(focused);
    const onReselect = jest.fn();
    render(
      <Stack pushed={pushed} tabs={tabs}>
        <Root onReselect={onReselect} />
      </Stack>,
    );
    press(tabs, { data });
    expect(onReselect).toHaveBeenCalledTimes(calls);
  });

  test('off the rail and on Android it listens for nothing: the native effect and Android’s own listener stand', () => {
    const tabs = tabsWith(true);
    const onReselect = jest.fn();
    const tree = render(
      <Stack pushed={false} tabs={tabs}>
        <Root onReselect={onReselect} />
      </Stack>,
    );
    expect(tabs.listeners).toHaveLength(0);
    act(() => tree.unmount());
    jest.replaceProperty(Platform, 'OS', 'android');
    mockEdge = 'trailing';
    render(
      <Stack pushed={false} tabs={tabs}>
        <Root onReselect={onReselect} />
      </Stack>,
    );
    expect(tabs.listeners).toHaveLength(0);
  });
});
