import type { NativeStackNavigationOptions } from 'expo-router';
import {
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import {
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';
import { RootBar, RootBarScrollView } from '../../modules/opax-root-bar';
import { designFlags } from '../design/flags';

export const scrollBarsAvailable = !!RootBarScrollView;

/** One native observer for a focused leaf screen, irrespective of list type. */
export function ScrollBars({
  children,
  enabled = true,
}: {
  children: ReactNode;
  enabled?: boolean;
}) {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const subscribe = useCallback(
    (notify: () => void) => {
      const focus = navigation?.addListener('focus', notify);
      const blur = navigation?.addListener('blur', notify);
      return () => {
        focus?.();
        blur?.();
      };
    },
    [navigation],
  );
  const focused = useSyncExternalStore(
    subscribe,
    () => navigation?.isFocused() ?? false,
    () => false,
  );
  useEffect(() => {
    // Warm links can replace parameters on an already focused route.
    if (
      enabled &&
      scrollBarsAvailable &&
      designFlags.fadeBarsOnScroll &&
      navigation?.isFocused()
    )
      void RootBar?.revealScrollBars?.();
  }, [navigation, enabled, route?.key, route?.params]);
  useEffect(() => {
    if (
      !navigation ||
      !enabled ||
      !scrollBarsAvailable ||
      !designFlags.fadeBarsOnScroll
    )
      return;
    const reveal = () => {
      if (navigation.isFocused()) void RootBar?.revealScrollBars?.();
    };
    const focus = navigation.addListener('focus', reveal);
    // A selected tab pressed again need not change focus. Reveal at the tap,
    // before the native or existing rail handler starts its scroll to top.
    let parent = navigation.getParent?.();
    while (parent && parent.getState?.().type !== 'tab')
      parent = parent.getParent?.();
    const tab = parent?.addListener('tabPress' as never, reveal);
    return () => {
      focus();
      tab?.();
    };
  }, [navigation, enabled]);
  return RootBarScrollView && designFlags.fadeBarsOnScroll ? (
    <RootBarScrollView active={focused} headerShown={enabled} style={fill}>
      {children}
    </RootBarScrollView>
  ) : (
    children
  );
}

/**
 * Navigator shells have no header and their child stack owns the observer.
 * Screens with deliberately absent native navigation (Welcome, term popovers,
 * or photo chrome toggled off) retain their own controls.
 */
export function scrollBarsLayout({
  options,
  children,
}: {
  options: NativeStackNavigationOptions;
  children: ReactElement;
}) {
  // The production layout has no scroll observer, focus subscription or
  // wrapper. UIKit sees the page's real scroll view directly.
  if (!designFlags.fadeBarsOnScroll || !scrollBarsAvailable) return children;
  return (
    <ScrollBars enabled={options.headerShown !== false}>{children}</ScrollBars>
  );
}

const fill = { flex: 1 };
