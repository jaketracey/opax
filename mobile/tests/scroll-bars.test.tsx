import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import { View, View as MockNativeView } from 'react-native';
import { useEffect, type ReactNode } from 'react';
import { scrollBarsLayout } from '../src/navigation/scroll-bars';
import { RootBar } from '../modules/opax-root-bar';

let mockFlag = true;
jest.mock('../src/design/flags', () => ({
  designFlags: {
    get fadeBarsOnScroll() {
      return mockFlag;
    },
  },
}));
jest.mock('../modules/opax-root-bar', () => ({
  RootBar: { supportsScrollFade: () => true, revealScrollBars: jest.fn() },
  RootBarScrollView: function NativeBars(props: {
    active: boolean;
    headerShown: boolean;
    children: ReactNode;
  }) {
    return <MockNativeView testID="native-scroll-bars" {...props} />;
  },
}));

afterEach(() => {
  mockFlag = true;
  jest.clearAllMocks();
});
function mount(headerShown?: boolean) {
  const listeners = new Map<string, Set<() => void>>();
  let focused = true;
  const remove = jest.fn();
  let tabPress: (() => void) | undefined;
  const navigation = {
    isFocused: () => focused,
    getParent: () => ({
      getState: () => ({ type: 'tab' }),
      addListener: (_name: string, listener: () => void) => {
        tabPress = listener;
        return remove;
      },
    }),
    addListener: (name: string, listener: () => void) => {
      const set = listeners.get(name) ?? new Set();
      set.add(listener);
      listeners.set(name, set);
      return remove;
    },
  };
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <NavigationContext.Provider value={navigation as never}>
        {scrollBarsLayout({
          options: { headerShown },
          children: <View testID="content" />,
        })}
      </NavigationContext.Provider>,
    );
  });
  return {
    tree,
    remove,
    reselect: () => act(() => tabPress?.()),
    focus: (next: boolean) =>
      act(() => {
        focused = next;
        listeners
          .get(next ? 'focus' : 'blur')
          ?.forEach((listener) => listener());
      }),
    bars: () => tree.root.findByProps({ testID: 'native-scroll-bars' }),
  };
}
test('every leaf screen gets one native observer that activates and resets with focus', () => {
  const screen = mount();
  expect(screen.bars().props.active).toBe(true);
  screen.focus(false);
  expect(screen.bars().props.active).toBe(false);
  screen.focus(true);
  expect(screen.bars().props.active).toBe(true);
  act(() => screen.tree.unmount());
  expect(screen.remove).toHaveBeenCalledTimes(4);
});
test('navigator shells and screens with deliberately absent native bars disable their observer', () => {
  const screen = mount(false);
  expect(screen.bars().props.headerShown).toBe(false);
  expect(screen.tree.root.findByProps({ testID: 'content' })).toBeTruthy();
});
test('the design flag turns the mechanism off in one place', () => {
  mockFlag = false;
  const screen = mount(true);
  expect(
    screen.tree.root.findAllByProps({ testID: 'native-scroll-bars' }),
  ).toHaveLength(0);
});
test('tab reselect reveals before scrolling to top, without waiting for a focus change', () => {
  const screen = mount();
  jest.mocked(RootBar!.revealScrollBars!).mockClear();
  screen.reselect();
  expect(RootBar?.revealScrollBars).toHaveBeenCalledTimes(1);
  screen.focus(false);
  screen.reselect();
  expect(RootBar?.revealScrollBars).toHaveBeenCalledTimes(1);
});
test('a warm link replacing parameters on the focused route reveals the bars', () => {
  const navigation = { isFocused: () => true, addListener: () => () => {} };
  const page = (slug: string) => (
    <NavigationContext.Provider value={navigation as never}>
      <NavigationRouteContext.Provider
        value={{ key: 'reader', name: 'doc', params: { slug } }}
      >
        {scrollBarsLayout({ options: {}, children: <View /> })}
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>
  );
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(page('one'));
  });
  expect(RootBar?.revealScrollBars).toHaveBeenCalledTimes(1);
  act(() => {
    tree.update(page('two'));
  });
  expect(RootBar?.revealScrollBars).toHaveBeenCalledTimes(2);
});
test('changing header visibility does not remount a screen, including the photo viewer', () => {
  let mounts = 0;
  function Page() {
    useEffect(() => {
      mounts += 1;
    }, []);
    return <View />;
  }
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(scrollBarsLayout({ options: {}, children: <Page /> }));
  });
  act(() => {
    tree.update(
      scrollBarsLayout({ options: { headerShown: false }, children: <Page /> }),
    );
  });
  act(() => {
    tree.update(
      scrollBarsLayout({ options: { headerShown: true }, children: <Page /> }),
    );
  });
  expect(mounts).toBe(1);
});
