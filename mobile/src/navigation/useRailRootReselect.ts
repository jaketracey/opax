import {
  NavigationContext,
  NavigationRouteContext,
} from 'expo-router/react-navigation';
import { useContext, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useVerticalBarEdge } from '../../modules/opax-root-bar';

type TabPress = { data?: { isPrevented?: boolean } };
/** The tab screen that holds the stack: its listeners hear its own tab. */
type TabScreenNavigation = {
  getState?: () => { type?: string };
  isFocused?: () => boolean;
  addListener?: (
    name: never,
    listener: (event: TabPress) => void,
  ) => () => void;
};

/**
 * The closed Duo doesn't always forward a reselect to a nested list (Bills).
 * Listen on that tab only and leave pushes, switches and other layouts to UIKit.
 */
export function useRailRootReselect(onReselect: () => void, enabled = true) {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const rail = useVerticalBarEdge() !== 'unspecified';
  const handler = useRef(onReselect);
  useEffect(() => {
    handler.current = onReselect;
  }, [onReselect]);
  const active = Platform.OS === 'ios' && rail && enabled;
  const key = route?.key;
  useEffect(() => {
    if (!active || !navigation || !key) return;
    // The stack's parent is its own tab's screen: a listener there hears
    // presses on that tab alone. (The tab route's nested `state` cannot name
    // the stack: it is unset until something navigates inside the tab.)
    const tab = navigation.getParent?.() as TabScreenNavigation | undefined;
    if (tab?.getState?.().type !== 'tab') return;
    return tab.addListener?.('tabPress' as never, (event) => {
      if (event.data?.isPrevented) return;
      // Pressed from another tab: a switch, which leaves the page where it is.
      if (!tab.isFocused?.()) return;
      // The root itself, with nothing pushed over it.
      const stack = navigation.getState();
      if (stack.index !== 0 || stack.routes[0]?.key !== key) return;
      requestAnimationFrame(() => handler.current());
    });
  }, [active, navigation, key]);
}
