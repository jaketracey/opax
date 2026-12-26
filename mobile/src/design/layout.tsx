import { Pressable } from './pressable';
import { type Href } from 'expo-router';
import { NavigationContext } from 'expo-router/react-navigation';
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type RefreshControlProps,
  type ViewProps,
} from 'react-native';
import {
  barBacking,
  barScrollEdges,
  clearBars,
  clearBarStyle,
  glassBar,
  opaqueBar,
  useClearRailBar,
  useRailBar,
} from '../navigation/chrome';
import { ScrollViewMarker } from 'react-native-screens/experimental';
import { useVerticalBarEdge } from '../../modules/opax-root-bar';
import { useAndroidRootScroll } from '../navigation/useAndroidRootScroll';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useSafeSetOptions } from '../navigation/preview';
import { useSolidRailBacking } from '../navigation/solid-rail';
import { useFloatingBarClearance } from '../navigation/floating-bar';
import {
  useRootBarAppearance,
  useRailSolidRoot,
} from '../navigation/useRootBarAppearance';
import { useTitleOnScroll } from '../navigation/useTitleOnScroll';
import { useAccessibilitySize, useReduceMotion } from './accessibility';
import { ClearBarFade, useBarFadeScroll } from './bar-fade';
import type { GroundFadeGround } from './ground-fade';
import {
  columnBreakout,
  columns,
  sizeClassFor,
  RegionProvider,
  SidebarSafe,
  useColumnChoice,
  useAdaptiveDevice,
  useLayout,
  useMeasuredRegion,
} from './adaptive';
import { useInCard } from './card';
import { copy } from './copy';
import { designFlags } from './flags';
import type { DateInput } from './format';
import { Gloss, useGlossEntry } from './gloss';
import { Icon } from './icon';
import { useRefreshCommand } from './keyboard';
import { RowLink } from './row-link';
import { SourceSection } from './source';
import {
  ColumnMarginContext,
  RowCellInsetContext,
  RowInsetContext,
  RowSelectedContext,
  SurfaceContext,
} from './row-padding';
import { usePaneBar, useSplitPane } from './split';
import { useHeaderBottom } from './useHeaderBottom';
import { useLayoutProbe } from '../perf/layout-probe';
import { ScreenSectionGapContext, StatePageProvider } from './states';
import { Heading, Text } from './text';
import {
  hairline,
  layout,
  minimumTarget,
  radii,
  rhythm,
  textStyles,
  rhythmRegular,
} from './tokens';
import { makeStyles, useColors } from './use-colors';
import { useStableKeyboard } from './useStableKeyboard';

// The compatibility button's notes-only adapter now presents /rule.

/**
 * How far a Screen's column starts from its scroll view's leading edge: the
 * content's leading padding. Decorative art that bleeds to the screen's
 * edge (Today's dot map) measures from here, not from the window, which is
 * wider wherever a sidebar or a vertical bar takes a side of it. Null
 * outside a Screen.
 */
export const ScreenGutterContext = createContext<number | null>(null);

/**
 * The column a screen's content sits in. On compact width (every iPhone,
 * and a narrow iPad window) content uses the 16 or 20 pt screen margin. On regular width it is centred at `readable` (700pt,
 * long text) or `wide` (1180pt, front pages and grids), and the children
 * read the column's width from `useLayout()`. Screens built on a FlatList
 * use it directly: `onLayout` on the list, `content` in its
 * contentContainerStyle, `inner` in a `RegionProvider` around the rows, and
 * `bar` (a split pane's Back and actions, or null) first in the header.
 * `breakout` is how far a figure in a readable column may reach past each
 * side to fill the wide one (the money map's scene); 0 on compact.
 */
export function useScreenColumn(
  own: keyof typeof columns = 'readable',
  automaticInsets = true,
) {
  const column = useColumnChoice(own);
  const [onLayout, region] = useMeasuredRegion();
  const outer = useLayout();
  const insets = useContext(SafeAreaInsetsContext);
  const inPane = useSplitPane() !== null;
  const adaptive = useAdaptiveDevice();
  // SidebarSafe and split panes already own their horizontal safe area.
  // UIKit adjusts a phone scroll view on each side, including a vertical bar.
  // On an adaptive iPhone (Duo) Screen's SidebarSafe already pads each side
  // by the screen's own insets, vertical bars included (the window-level
  // insets here do not see them), so this applies only to other phones.
  const nativeSides =
    Platform.OS === 'ios' &&
    outer.rule !== 'pad' &&
    !inPane &&
    !adaptive &&
    insets?.left !== insets?.right;
  const left = nativeSides ? (insets?.left ?? 0) : 0;
  const right = nativeSides ? (insets?.right ?? 0) : 0;
  const width = Math.max(0, (region?.width ?? outer.width) - left - right);
  const regular = sizeClassFor(width, outer.rule) === 'regular';
  const inset = regular
    ? Math.max(rhythmRegular.screen, Math.round((width - columns[column]) / 2))
    : width < 414
      ? 16
      : 20;
  const content = {
    paddingHorizontal: inset,
    ...(!automaticInsets
      ? { paddingLeft: inset + left, paddingRight: inset + right }
      : {}),
  };
  const inner = region
    ? { width: Math.max(0, width - inset * 2), height: region.height }
    : null;
  const breakout = columnBreakout(width, column, outer.rule);
  // Inside a split pane: its Back and actions, first in the content.
  const bar = usePaneBar();
  return { onLayout, content, inner, bar, breakout, regular };
}

/**
 * How long the offset must stay still after the cut turns off before the
 * page is checked against where it should be, and how far short counts.
 */
export const CUT_SETTLE_MS = 300;
const CUT_SETTLE_SLACK = 1;

/** Half a point of rounding between UIKit's inset and the reported bar. */
const underBarSlack = 1;
const stickyFirst = [0];
/**
 * The lowest offset a drag has started from while Screen pins a band: the
 * offset at rest, below the bar. Null until the reader first drags.
 */
export const PinnedRestContext = createContext<number | null>(null);
/**
 * True when Screen's scroll view starts at the safe area's top edge
 * (`clipAboveSafeTop`): the pinned band then holds at the scroll view's own
 * top, with no bar to stand clear of.
 */
export const PinnedAtTopContext = createContext(false);

/**
 * Screen's pinned band: it scrolls with the content until its top meets the
 * bar's bottom edge, then holds there. React Native's own sticky header
 * holds at the scroll view's top, which runs under the translucent bar, so
 * the band would hide behind the bar and the search field. This is that
 * header (ScrollViewStickyHeader) with the stick point moved down by the
 * header's height; Fabric needs the same explicit value on each commit, or a
 * re-render would put the band back where the last commit left it.
 *
 * The header height alone is not enough: with Search's field active it still
 * counts the hidden large title (about 240 pt over a 123 pt bar) until the
 * page scrolls, which pushed the band below the count line at rest. So the
 * band holds its place until the reader drags, and sticks no earlier than
 * its own top margin past the offset that drag started from at rest.
 */
function BarStickyHeader(props: {
  children?: ReactNode;
  onLayout: (event: LayoutChangeEvent) => void;
  scrollAnimatedValue: Animated.Value;
  nativeID?: string | null;
}) {
  const styles = useStyles();

  const { scrollAnimatedValue } = props;
  const headerBottom = useHeaderBottom();
  const rest = useContext(PinnedRestContext);
  const atTop = useContext(PinnedAtTopContext);
  const [top, setTop] = useState<number | null>(null);
  const [latest, setLatest] = useState<number | null>(null);
  const translateY = useMemo(() => {
    if (top === null || (!atTop && rest === null))
      return scrollAnimatedValue.interpolate({
        inputRange: [-1, 0],
        outputRange: [0, 0],
      });
    // A scroll view cut at the safe area's top edge has no bar over it and
    // no inset: the band holds once its own top reaches the scroll view's.
    const stick = atTop ? top : Math.max(top - headerBottom, rest! + top);
    return scrollAnimatedValue.interpolate({
      inputRange: [stick - 1, stick, stick + 1],
      outputRange: [0, 0, 1],
      extrapolateLeft: 'clamp',
      extrapolateRight: 'extend',
    });
  }, [scrollAnimatedValue, top, headerBottom, rest, atTop]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const id = translateY.addListener(({ value }) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setLatest(value), stickyDebounce);
    });
    return () => {
      translateY.removeListener(id);
      if (timer) clearTimeout(timer);
    };
  }, [translateY]);
  const child = Children.only(props.children) as ReactElement<{
    style?: ViewProps['style'];
  }>;
  return (
    <Animated.View
      collapsable={false}
      nativeID={props.nativeID ?? undefined}
      testID="screen-pinned-header"
      onLayout={(event) => {
        setTop(event.nativeEvent.layout.y);
        props.onLayout(event);
      }}
      style={[child.props.style, styles.stuck, { transform: [{ translateY }] }]}
      // Not in the public Animated.View type; createAnimatedComponent reads it.
      {...{
        passthroughAnimatedPropExplicitValues:
          latest === null
            ? null
            : { style: { transform: [{ translateY: latest }] } },
      }}
    >
      {cloneElement(child, { style: styles.fillPinned })}
    </Animated.View>
  );
}
/** React Native's sticky header settles its explicit value after 64 ms. */
const stickyDebounce = 64;

/**
 * The top padding a page's fixed state needs under a clear bar beside a
 * vertical bar (the closed iPhone Duo), where a tab stack's pushed pages run
 * under the bar. UIKit insets a scroll view below the title band; a skeleton
 * or a whole-page message in a plain View starts at the window's top edge,
 * under the band and its title. Zero under an opaque bar (iPhone, iPad, the
 * unfolded Duo, and the same page opened in a sheet).
 */
export function useClearBarTop(): number {
  const bottom = useHeaderBottom();
  return useClearRailBar() ? bottom : 0;
}

/** When a late scroll view is looked at after mount (ms). */
const restChecks = [400, 900, 1500];
/** After this long from mount the page has settled, and is the reader's. */
const restWindow = 2500;

/**
 * A scroll view that mounts after its page is already on screen (a skeleton
 * swapped for the loaded page, a message for a list) under a clear bar beside
 * a vertical bar. UIKit insets a scroll view that is there when the page
 * arrives and leaves it at rest. One that arrives later starts at offset 0,
 * under the title band, and UIKit's two inset steps (the 24 pt safe area,
 * then the band) are a race with the push: it has been left 24 pt past rest,
 * its heading under the band's edge (party page, b71 review).
 * This watches the offset and, while it settles (the first seconds from
 * mount) and until the reader drags, corrects up to one header height
 * of drift from rest. `contentOffset` is the command: the prop
 * sets the native offset unclamped, where `scrollTo` needs overflow enabled.
 * Spread `props` on the scroll view; inert under an opaque bar.
 */
export function useClearBarRest(restTop?: number) {
  const barTop = useClearBarTop();
  const top = restTop ?? barTop;
  const navigation = useContext(NavigationContext);
  const y = useRef<number | null>(null);
  // The check is over once the reader drags or the settling time has passed.
  // Nothing after that is this hook's business: a VoiceOver scroll (which
  // begins no drag) once the page has settled, and a return from another
  // page, are left alone.
  const done = useRef(false);
  const [offset, setOffset] = useState<{ x: number; y: number } | undefined>();
  const check = useCallback(() => {
    if (!barTop || done.current || y.current === null) return;
    // A compact heading reclaims part or all of the inset. UIKit can
    // still carry it forward by a bar height during the push (44 pt on
    // Duo). Bound the correction to the same one-bar range, even at top 0.
    if (y.current > -top + underBarSlack && y.current <= barTop - top)
      // The prop only acts when it changes, and UIKit can carry the view off
      // again after a correction: a hundredth of a point makes each one new.
      setOffset((now) => ({
        x: 0,
        y: (now?.y ?? 0) === -top ? -top - 0.01 : -top,
      }));
  }, [barTop, top]);
  useEffect(() => {
    if (!barTop) return;
    const timers = restChecks.map((ms) => setTimeout(check, ms));
    timers.push(
      setTimeout(() => {
        check();
        done.current = true;
      }, restWindow),
    );
    // The view is carried off as the push ends, which under load is later
    // than any fixed time from mount (3 of 10 opens were missed without
    // this); look then, and once more when that has had time to land.
    const end = (
      navigation as
        | {
            addListener?: (name: string, listener: () => void) => () => void;
          }
        | undefined
    )?.addListener?.('transitionEnd', () => {
      check();
      timers.push(setTimeout(check, 250));
    });
    return () => {
      timers.forEach(clearTimeout);
      end?.();
    };
  }, [barTop, check, navigation]);
  const track = useCallback(
    (offsetY: number) => {
      // Being seen at rest ends nothing: in the race the view is at rest
      // first and is carried 24 pt past it afterwards (6 of 10 opens were
      // left there when rest ended the check).
      if (done.current) return;
      y.current = offsetY;
      // Correct the first displaced frame without waiting for a timer.
      if (restTop !== undefined) check();
    },
    [restTop, check],
  );
  const drag = useCallback(() => {
    done.current = true;
  }, []);
  const list = useMemo(
    () =>
      barTop
        ? {
            contentOffset: offset,
            scrollEventThrottle: 16,
            onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
              track(event.nativeEvent.contentOffset.y),
            onScrollBeginDrag: drag,
          }
        : null,
    [barTop, offset, track, drag],
  );
  return {
    track,
    drag,
    contentOffset: barTop ? offset : undefined,
    /** For a list with no scroll handlers of its own. */
    list,
  };
}

// Keep the same native parent when the Duo unfolds and the rail moves.
// Removing the marker would remount the list and lose the reading position.
function useHeadingMarker(ownsHeading: boolean) {
  const adaptive = useAdaptiveDevice();
  return ownsHeading && adaptive && Platform.OS === 'ios' && !Platform.isPad;
}

// The stack sets its edge on the first scroll view it can find. During
// a push or a skeleton handoff that can be the outgoing view. Apply the
// same edges to the incoming scroll view when it mounts, so its heading
// is sharp at rest, even when the last page was scrolled.
function railScroll(
  page: ReactElement,
  edges?: React.ComponentProps<typeof ScrollViewMarker>['scrollEdgeEffects'],
) {
  return edges ? (
    <ScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={edges}>
      {page}
    </ScrollViewMarker>
  ) : (
    page
  );
}

function PageScroll({
  edges,
  ...props
}: React.ComponentPropsWithRef<typeof ScrollView> & {
  edges?: React.ComponentProps<typeof ScrollViewMarker>['scrollEdgeEffects'];
}) {
  return railScroll(<ScrollView {...props} />, edges);
}

/**
 * `useClearBarRest` for a page's own list, which it wraps. The hook reads the
 * stack's descriptors, which change on every `setOptions`; a page that sets
 * options as it renders (`RouteOptions` with inline options) and read them
 * itself re-rendered without end ("Maximum update depth exceeded", the people
 * lists in the b71 review). Only this child subscribes, and only beside a
 * vertical bar. It adds its props to the list element the page made, so the
 * page's row functions keep their identity and no row is rebuilt. The
 * list's own scroll handlers still run.
 */
type ListScroll = {
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScrollBeginDrag?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
};
export function ClearBarRest({
  children,
  ground,
  rest = true,
  titleInContent = false,
}: {
  children: ReactElement<ListScroll>;
  /** A full-page reader leads with its own heading. */
  titleInContent?: boolean;
  /** The page's ground, which the fade under the bar takes. */
  ground?: GroundFadeGround;
  /**
   * False for a list that places itself (a reader restoring its place):
   * it takes the fade alone, and keeps its own offset.
   */
  rest?: boolean;
}) {
  const { list } = useClearBarRest();
  // Under the stack's clear bar (iOS 26) a page's own list fades into the
  // page's ground behind the bar, as a Screen page does: a clear bar with no
  // fade let rows run through the title. The fade follows the list's scroll
  // on the UI thread. A detail pane has no bar of its own. Beside a vertical
  // bar the native title stays pinned above the same soft edge.
  const headerBottom = useHeaderBottom();
  const inPane = useSplitPane() !== null;
  const fades =
    !!list && !inPane && clearBars && Platform.OS === 'ios' && glassBar();
  const edge = useVerticalBarEdge();
  const safe = useContext(SafeAreaInsetsContext);
  const keepMarker = useHeadingMarker(titleInContent && !inPane);
  const setOptions = useSafeSetOptions();
  const compactRail = titleInContent && fades && edge !== 'unspecified';
  const restTop = compactRail ? (safe?.top ?? 0) : undefined;
  const bottom = safe?.bottom ?? 0;
  const [pastTop, setPastTop] = useState(false);
  const wasClear = useRef(false);
  const clearHeading = compactRail && !pastTop;
  useLayoutEffect(() => {
    if (!inPane && (clearHeading || wasClear.current)) {
      setOptions({
        scrollEdgeEffects: {
          ...barScrollEdges(edge, 'soft'),
          top: clearHeading ? 'hidden' : 'soft',
        },
      });
    }
    wasClear.current = clearHeading;
  }, [setOptions, inPane, edge, clearHeading]);
  const fadeScroll = useBarFadeScroll(fades);
  const { onScroll: fadeOnScroll } = fadeScroll;
  const own = children.props.onScroll;
  const ownDrag = children.props.onScrollBeginDrag;
  const props = useMemo(() => {
    if (!list) return null;
    const held = rest
      ? list
      : { scrollEventThrottle: list.scrollEventThrottle };
    return {
      ...held,
      ...(restTop === undefined
        ? {}
        : {
            contentInsetAdjustmentBehavior: 'never' as const,
            contentInset: { top: restTop, bottom },
            contentOffset: { x: 0, y: -restTop },
          }),
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (restTop !== undefined)
          setPastTop(
            event.nativeEvent.contentOffset.y + restTop > underBarSlack,
          );
        if (fades) fadeOnScroll(event);
        if (rest) list.onScroll(event);
        own?.(event);
      },
      onScrollBeginDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (rest) list.onScrollBeginDrag();
        ownDrag?.(event);
      },
    };
  }, [list, rest, fades, fadeOnScroll, own, ownDrag, restTop, bottom]);
  return (
    <>
      {railScroll(
        props ? cloneElement(children, props) : children,
        compactRail
          ? {
              ...barScrollEdges(edge, 'soft'),
              top: pastTop ? 'soft' : 'hidden',
            }
          : keepMarker
            ? {}
            : undefined,
      )}
      {fades ? (
        <ClearBarFade
          y={fadeScroll.y}
          bottom={headerBottom}
          ground={ground}
          restTop={restTop}
        />
      ) : null}
    </>
  );
}

/**
 * A pushed page's whole-screen state that does not scroll: a skeleton or a
 * message in a plain View. It clears the bar where the page runs under one
 * (`useClearBarTop`); elsewhere it is the View it replaces.
 *
 * It sits inside the side safe area, as a Screen page does: beside a
 * vertical tab bar (the Duo's outer display) a plain View runs under the
 * bar, and its message was centred half a bar's width towards it, with
 * long lines reaching under it.
 */
export function FixedPage({ style, ...props }: ViewProps) {
  const top = useClearBarTop();
  return (
    <SidebarSafe>
      <View {...props} style={top ? [style, { paddingTop: top }] : style} />
    </SidebarSafe>
  );
}

/**
 * A scrolling screen on paper, under the native navigation bar. It is the
 * first scroll view in the screen, so the large title collapses and the
 * content clears the bars. Root screens take their title from the stack.
 * On iPad regular width its content is a centred column (`column`).
 */
export function Screen({
  testID,
  children,
  pinned,
  clipAboveSafeTop,
  refreshControl,
  scrollRef,
  onScroll,
  column = 'readable',
  grouped = false,
  centred = false,
  barTitle,
  titleInContent = false,
  offline,
  onLayout: onPageLayout,
  onContentLayout,
  maintainVisibleContentPosition,
  contentInsetAdjustmentBehavior = 'automatic',
  scrollToOverflowEnabled = false,
  clampScrollOnContentChange = false,
  keyboardInsets = true,
  artUnderTitle = false,
  compactAndroidTitle = false,
}: {
  /**
   * The page draws art behind its large title (Today's dot map). Before
   * iOS 26 the tab root's bar is opaque, so its route runs the page under
   * the bar instead (navigation/stack/screen.tsx, `artUnderTitle`), and the
   * bar is clear while the title is expanded and opaque once it collapses.
   */
  artUnderTitle?: boolean;
  /** Keep the Android root heading in the toolbar even at the resting top. */
  compactAndroidTitle?: boolean;
  onLayout?: ViewProps['onLayout'];
  /** The rendered content, rather than the surrounding scroll viewport. */
  onContentLayout?: ViewProps['onLayout'];
  maintainVisibleContentPosition?: React.ComponentProps<
    typeof ScrollView
  >['maintainVisibleContentPosition'];
  contentInsetAdjustmentBehavior?: React.ComponentProps<
    typeof ScrollView
  >['contentInsetAdjustmentBehavior'];
  /** Opt in only for header-aware top resets; ordinary anchor scrolls clamp. */
  scrollToOverflowEnabled?: boolean;
  /** Async front pages may lose blocks while the reader is at the end. */
  clampScrollOnContentChange?: boolean;
  /**
   * iOS: inset the content for the keyboard. React Native's handler hears
   * every keyboard in the window, a sheet's over this page included, and
   * re-applies the offset through a clamp that ignores UIKit's automatic top
   * inset. A tab root resting under its large title (offset -headerBottom)
   * then lands at 0, its first lines under the bar. Pages with no text field
   * of their own turn it off (Your MP under the seat chooser, b67).
   */
  keyboardInsets?: boolean;
  testID?: string;
  grouped?: boolean;
  /** Centre a whole-screen state while allowing AX content to scroll. */
  centred?: boolean;
  barTitle?: string;
  /** The page owns its heading, including while its title is still loading. */
  titleInContent?: boolean;
  offline?: { savedAt: DateInput | null } | null;
  scrollRef?: Ref<ScrollView>;
  onScroll?: (y: number) => void;
  children: ReactNode;
  /**
   * iOS: a control first in the content that stays in view under the bar
   * once the page scrolls (Search's scope control, sweep 1, item 1). Other
   * platforms draw it first in the content and let it scroll.
   */
  pinned?: ReactNode;
  /**
   * iOS: nothing the page scrolls is drawn above the safe area's top edge
   * (the status bar's lower edge), whatever the bar's background is. For a
   * page whose bar is hidden while it scrolls (Search with its field
   * active on iOS 26): rows otherwise run up through the clock, above the
   * pinned band. Ask for it only while the bar is hidden: under a bar that
   * is showing, UIKit would draw its large title in the space and the
   * pinned band would hold behind the bar. The scroll view itself starts at that edge and clips to
   * its own frame; nothing is painted over the content. UIKit then gives it
   * no top inset, so the content rests where it did, and a pinned band
   * holds at the scroll view's own top (BarStickyHeader is told so).
   */
  clipAboveSafeTop?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** The content column on regular width: `readable` (700pt) or `wide`. */
  column?: keyof typeof columns;
}) {
  const colors = useColors();
  const styles = useStyles();

  const { onLayout, content, inner, bar, regular } = useScreenColumn(
    column,
    contentInsetAdjustmentBehavior !== 'never',
  );
  // With UIKit's own side insets (nativeSides) the scroll view's content
  // starts inside them, so this is measured from that inset edge, not the
  // scroll view's. No current iPhone differs: its two landscape insets are
  // equal, so nativeSides is off.
  const gutter = content.paddingLeft ?? content.paddingHorizontal;
  // On iOS the briefing uses white paper with hairline-edged groups.
  // Preserve the group context for row insets and card clipping.
  const surface = grouped && designFlags.groupedSurfaces ? 'sunken' : 'paper';
  const ground = Platform.OS === 'ios' ? 'paper' : surface;
  const clearance = useFloatingBarClearance();
  const androidScroll = useRef<ScrollView>(null);
  // iOS, for a page that passes no `scrollRef` of its own.
  const ownScroll = useRef<ScrollView>(null);
  const androidRoot = useAndroidRootScroll(
    androidScroll,
    colors[ground],
    compactAndroidTitle,
  );
  const androidOwnsBar = androidRoot.ownsBar;
  const setOptions = useSafeSetOptions();
  const inPane = useSplitPane() !== null;
  // Content under the bar: its top has passed the bar's bottom edge. At rest
  // UIKit insets the content to that edge exactly, so this is off. The bar
  // height is the one last reported (debounced), which holds the expanded
  // large title until a collapse settles, so this turns on from the first
  // point of scroll, the collapse included, not only once text runs under
  // the collapsed bar.
  const headerBottom = useHeaderBottom();
  const scrollY = useRef<number | null>(null);
  const [underBar, setUnderBar] = useState(false);
  const [pastTop, setPastTop] = useState(false);
  const checkUnderBar = useCallback(() => {
    if (Platform.OS !== 'ios' || scrollY.current === null) return;
    setUnderBar(scrollY.current + headerBottom > underBarSlack);
  }, [headerBottom]);
  useLayoutEffect(checkUnderBar, [checkUnderBar]);
  const nativeRoot = useRootBarAppearance(setOptions, {
    ground: colors[ground],
    disabled: inPane,
    underBar,
  });
  const clearExpandedBar =
    artUnderTitle && Platform.OS === 'ios' && !Platform.isPad && !glassBar();
  const backed = useSolidRailBacking();
  const clearRail = useClearRailBar();
  const onRail = useRailBar() !== null;
  const safeArea = useContext(SafeAreaInsetsContext);
  const safeTop = safeArea?.top ?? 0;
  // With the controls on the rail, a pushed page with its own heading
  // needs only the vertical safe area. UIKit updates its automatic inset
  // before the stack reports the new header height (44 to 82 pt on Duo).
  // Subtracting that height can move or clip the portrait mid-push.
  // SidebarSafe already keeps both sides clear of the rail.
  const ownsHeading = !nativeRoot && !inPane && (!!barTitle || titleInContent);
  const keepMarker = useHeadingMarker(ownsHeading);
  const compactRail =
    onRail &&
    clearRail &&
    ownsHeading &&
    !pinned &&
    !clipAboveSafeTop &&
    contentInsetAdjustmentBehavior === 'automatic';
  const restTop = compactRail ? safeTop : undefined;
  const rest = useClearBarRest(restTop);
  const edge = useVerticalBarEdge();
  const clearHeading = compactRail && !pastTop;
  const headingEdges = useMemo(
    () => ({
      ...barScrollEdges(edge, 'soft'),
      top: clearHeading ? ('hidden' as const) : ('soft' as const),
    }),
    [edge, clearHeading],
  );
  const wasClearHeading = useRef(false);
  const wasBacked = useRef(false);
  const wasOnRail = useRef(false);
  useLayoutEffect(() => {
    // A detail pane must not recolour its parent route's navigation bar.
    if (inPane || nativeRoot) return;
    setOptions({
      // An Android tab root's bar belongs to useAndroidRootScroll (ground at
      // rest, raised once scrolled). This effect runs after that hook's, so
      // writing the ground here on a live appearance switch left a scrolled
      // bar in the page colour.
      // Under the clear rail bar the page is the ground: no colour, no line.
      ...(androidOwnsBar
        ? {}
        : clearRail
          ? clearBarStyle(opaqueBar(colors[ground]))
          : opaqueBar(colors[ground])),
      ...(clearExpandedBar
        ? { headerLargeStyle: { backgroundColor: 'transparent' } }
        : {}),
      ...(backed
        ? barBacking(colors[ground])
        : wasBacked.current
          ? { headerBackground: undefined }
          : {}),
      ...(clearHeading || wasClearHeading.current
        ? { scrollEdgeEffects: headingEdges }
        : {}),
      // Beside a vertical bar UIKit's bar background stops short of the top
      // edge, and what shows above it is the screen's container. A sheet's
      // stack paints that in its own ground (Account: the darker grouped
      // one), so a paper page there had a darker strip above its paper bar
      // (Methods, Datasets, Portraits, Photo credits). A sheet cannot take
      // the backing view, so the container takes the page's ground instead.
      // Opened out, the stack's own container ground comes back.
      ...(onRail
        ? { contentStyle: { backgroundColor: colors[ground] } }
        : wasOnRail.current
          ? { contentStyle: undefined }
          : {}),
    });
    wasClearHeading.current = clearHeading;
    wasBacked.current = backed;
    wasOnRail.current = onRail;
  }, [
    setOptions,
    ground,
    inPane,
    nativeRoot,
    backed,
    clearRail,
    onRail,
    headingEdges,
    clearHeading,
    clearExpandedBar,
    colors,
    androidOwnsBar,
  ]);
  const pinnedHere = Platform.OS === 'ios' && !!pinned;
  const railSolidRoot = useRailSolidRoot();
  // Under a clear root bar the page fades into its own ground behind the
  // bar as content goes under it, on the UI thread. A solid bar (the
  // legibility settings, read by the fade itself; a rail root's search
  // field) covers its own content.
  // A pushed page under the stack's clear bar fades the same way, beside a
  // vertical bar too, with a light tint over the native blur. A detail pane has no bar of its own.
  const barFade =
    clearBars &&
    Platform.OS === 'ios' &&
    glassBar() &&
    (nativeRoot ? !railSolidRoot : clearRail && !inPane);
  const fadeScroll = useBarFadeScroll(barFade);
  // Before iOS 26 every bar a pinned band sits under is opaque, and UIKit
  // lays the scroll view out below it: React Native's own sticky header
  // holds at the right place. BarStickyHeader subtracts the bar's height
  // for a scroll view that runs under the bar, which there held Search's
  // scope control about 170 pt below the bar, over the rows (iOS 18.4).
  const belowBar =
    (nativeRoot && railSolidRoot) || (!glassBar() && !clearExpandedBar);
  // Only where the scroll view runs under the bar: below an opaque bar it
  // already starts under it, and a margin would only add a blank band.
  // Turning the cut on or off moves the scroll view's frame by `safeTop`.
  // The offset needs no correction here: UIKit moves it with the top inset
  // it gives the scroll view (the inset goes to 0 as the frame drops below
  // the status bar, and back), so scrolled rows stay where the bar's own
  // hiding and return leave them (measured on iOS 26.3: 358 → 474 → 358).
  const clipTop =
    Platform.OS === 'ios' && clipAboveSafeTop && !belowBar ? safeTop : 0;
  // One case UIKit does not get right: at the END of a list. As the cut
  // turns off the frame grows by `safeTop`, the end of the scroll range is
  // that much nearer, and React Native cuts the offset back to it before
  // UIKit takes the same amount off for the inset: the page ends `safeTop`
  // short of its end (iOS 26.3: 548 → 370, where 432 was the end).
  //
  // So the range is given `safeTop` of room at its end in the same commit
  // that turns the cut off (set while rendering, so it reaches the scroll
  // view with the new frame), and it is taken back once the bar has
  // settled. The clamp then has nothing to cut and UIKit's own move lands
  // the page exactly, in one motion.
  const [shownClipTop, setShownClipTop] = useState(clipTop);
  const [endRoom, setEndRoom] = useState(0);
  if (shownClipTop !== clipTop) {
    setShownClipTop(clipTop);
    setEndRoom(clipTop < shownClipTop ? shownClipTop - clipTop : 0);
  }
  // The fallback, should the page still end short: it was at its end when
  // the cut turned off (from the last scroll event while cut, never from
  // arithmetic on an offset that may be a frame old), and after the bar has
  // settled it is not. Then it scrolls to its end.
  const reduceMotion = useReduceMotion();
  const cutEnd = useRef({ atEnd: false, range: null as number | null });
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelSettle = useCallback(() => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = null;
  }, []);
  // A drag while the bar settles: the reader has taken over, so nothing
  // scrolls back. The room still goes at once: the timer cancelled here was
  // the only thing that would take it back, and left in place it is a blank
  // band under the last row until the field is next used.
  const takeOver = useCallback(() => {
    if (!settle.current) return;
    cancelSettle();
    setEndRoom(0);
  }, [cancelSettle]);
  const settleLater = useCallback(() => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      settle.current = null;
      setEndRoom(0);
      const y = scrollY.current;
      const { range } = cutEnd.current;
      const view =
        scrollRef && typeof scrollRef === 'object' ? scrollRef.current : null;
      // `range` is the end as the scroll view reported it after the cut
      // turned off; without such a report there is nothing sure to go to.
      if (y === null || range === null || !view) return;
      if (range - y > CUT_SETTLE_SLACK)
        view.scrollTo({ y: range, animated: !reduceMotion });
    }, CUT_SETTLE_MS);
  }, [scrollRef, reduceMotion]);
  const lastClipTop = useRef(clipTop);
  useLayoutEffect(() => {
    const delta = clipTop - lastClipTop.current;
    lastClipTop.current = clipTop;
    if (!delta) return;
    cancelSettle();
    if (delta > 0) {
      cutEnd.current = { atEnd: false, range: null };
      return;
    }
    // Off: the room is given back after the settle either way; the page
    // is looked at again only if it was at its end.
    cutEnd.current.range = null;
    settleLater();
  }, [clipTop, cancelSettle, settleLater]);
  useEffect(() => cancelSettle, [cancelSettle]);
  const [pinnedRest, setPinnedRest] = useState<number | null>(null);
  // A new band (Search submitted again) learns its rest offset again.
  if (!pinnedHere && pinnedRest !== null) setPinnedRest(null);
  const contentRoot = useRef<View>(null);
  // A measuring build only; does nothing without its build flag.
  useLayoutProbe(contentRoot, scrollY, headerBottom);
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const titleScroll = useRef<TitleScrollHandler | null>(null);
  const suppliedBridge = useContext(ScreenTitleContext);
  const heading = useRef<View | null>(null);
  const setHeading = useCallback((node: View | null) => {
    heading.current = node;
  }, []);
  const nativeTitle = useTitleOnScroll(
    Platform.OS === 'ios' ? heading : null,
    inPane || suppliedBridge ? undefined : barTitle,
  );
  const setNativeAnchorBottom = nativeTitle.setAnchorBottom;
  const setContentAnchor = useCallback(
    (bottom: number) => {
      setAnchorBottom(bottom);
      if (Platform.OS !== 'ios') setNativeAnchorBottom(bottom);
    },
    [setNativeAnchorBottom],
  );
  useLayoutEffect(() => {
    titleScroll.current =
      barTitle && suppliedBridge ? suppliedBridge(barTitle) : null;
  }, [barTitle, suppliedBridge]);
  useRefreshCommand(
    refreshControl?.props.onRefresh,
    !!refreshControl?.props.refreshing,
  );
  const bounds = useScrollBounds(
    clampScrollOnContentChange,
    Platform.OS === 'android' ? androidScroll : scrollRef,
  );
  useImperativeHandle(
    Platform.OS === 'android' ? scrollRef : undefined,
    () => androidScroll.current!,
    [],
  );
  const targetRef = clampScrollOnContentChange
    ? bounds.ref
    : Platform.OS === 'android'
      ? androidScroll
      : (scrollRef ?? ownScroll);
  return (
    <StatePageProvider refreshing={!!refreshControl?.props.refreshing}>
      <SidebarSafe style={[styles.screen, { backgroundColor: colors[ground] }]}>
        <PinnedRestContext.Provider value={pinnedRest}>
          <PinnedAtTopContext.Provider value={clipTop > 0}>
            <PageScroll
              edges={compactRail ? headingEdges : keepMarker ? {} : undefined}
              ref={targetRef}
              testID={testID}
              style={[
                styles.screen,
                { backgroundColor: colors[ground] },
                // Starts at the safe area's top edge. A scroll view clips to its
                // frame by itself; `overflow: 'hidden'` here would replace its
                // `overflow: 'scroll'` in layout, and its children would be laid
                // out as in a box of fixed height (the pinned band 0 pt tall).
                clipTop ? { marginTop: clipTop } : null,
              ]}
              contentInsetAdjustmentBehavior={
                compactRail ? 'never' : contentInsetAdjustmentBehavior
              }
              contentInset={
                compactRail
                  ? { top: safeTop, bottom: safeArea?.bottom ?? 0 }
                  : endRoom
                    ? { bottom: endRoom }
                    : undefined
              }
              scrollToOverflowEnabled={scrollToOverflowEnabled}
              contentOffset={nativeRoot ? undefined : rest.contentOffset}
              alwaysBounceVertical={Platform.OS === 'ios'}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={keyboardInsets}
              keyboardDismissMode="on-drag"
              refreshControl={refreshControl}
              contentContainerStyle={[
                styles.content,
                // Blank space on short pages must accept drags and refresh pulls.
                { flexGrow: 1 },
                content,
                compactAndroidTitle && androidOwnsBar
                  ? { paddingTop: 0 }
                  : null,
                regular ? { gap: rhythmRegular.section } : null,
                // The last block ends above the floating Today and Search buttons.
                clearance
                  ? { paddingBottom: rhythm.section + clearance }
                  : null,
              ]}
              maintainVisibleContentPosition={maintainVisibleContentPosition}
              onContentSizeChange={
                clampScrollOnContentChange
                  ? bounds.onContentSizeChange
                  : undefined
              }
              onLayout={(event) => {
                onLayout(event);
                onPageLayout?.(event);
                if (clampScrollOnContentChange) bounds.onLayout(event);
              }}
              onScroll={(event) => {
                if (clampScrollOnContentChange) bounds.onScroll(event);
                fadeScroll.onScroll(event);
                const y = event.nativeEvent.contentOffset.y;
                scrollY.current = y;
                if (lastClipTop.current > 0 || settle.current) {
                  // Only a page that is cut, or settling after it, reads
                  // where its end is.
                  const range =
                    (event.nativeEvent.contentSize?.height ?? 0) -
                    (event.nativeEvent.layoutMeasurement?.height ?? 0);
                  if (lastClipTop.current > 0)
                    cutEnd.current.atEnd = y >= range - CUT_SETTLE_SLACK;
                  else {
                    // The bar is still settling: note the end as it is now
                    // (only for a page that was at its end), and look again
                    // once the offset is quiet.
                    if (cutEnd.current.atEnd) cutEnd.current.range = range;
                    settleLater();
                  }
                }
                if (compactRail) setPastTop(y + safeTop > underBarSlack);
                rest.track(y);
                checkUnderBar();
                if (Platform.OS === 'android') androidRoot.onScroll(y);
                if (titleScroll.current) titleScroll.current(y, anchorBottom);
                else if (!inPane && barTitle) nativeTitle.onScroll(y);
                onScroll?.(y);
              }}
              onScrollBeginDrag={
                pinnedHere
                  ? (event) => {
                      takeOver();
                      rest.drag();
                      const y = event.nativeEvent.contentOffset.y;
                      // At rest UIKit's inset makes the offset negative; a drag
                      // that starts further down says nothing about the bar.
                      if (y < 0)
                        setPinnedRest((rest) =>
                          rest === null ? y : Math.min(rest, y),
                        );
                    }
                  : () => {
                      takeOver();
                      rest.drag();
                    }
              }
              onScrollEndDrag={
                clampScrollOnContentChange ? bounds.onScroll : undefined
              }
              onMomentumScrollEnd={
                clampScrollOnContentChange ? bounds.onScroll : undefined
              }
              scrollEventThrottle={16}
              stickyHeaderIndices={pinnedHere ? stickyFirst : undefined}
              // Under a solid bar the scroll view starts below the bar, and
              // React Native's own sticky header holds at the right place.
              StickyHeaderComponent={
                pinnedHere && !belowBar ? BarStickyHeader : undefined
              }
            >
              {pinnedHere ? (
                <View
                  testID="screen-pinned"
                  style={[
                    {
                      // Full width, so rows scrolling under it never show at its
                      // sides; its own content keeps the page margins.
                      marginLeft: -(
                        content.paddingLeft ?? content.paddingHorizontal
                      ),
                      marginRight: -(
                        content.paddingRight ?? content.paddingHorizontal
                      ),
                      paddingLeft:
                        content.paddingLeft ?? content.paddingHorizontal,
                      paddingRight:
                        content.paddingRight ?? content.paddingHorizontal,
                      backgroundColor: colors[ground],
                      // The content's own gap would stand between this band and
                      // the content; it keeps a line's space instead.
                      marginBottom:
                        rhythm.line -
                        (regular ? rhythmRegular.section : layout.sectionGap),
                    },
                  ]}
                >
                  <RegionProvider value={inner}>
                    <SurfaceContext.Provider value={surface}>
                      {pinned}
                    </SurfaceContext.Provider>
                  </RegionProvider>
                </View>
              ) : null}
              <RegionProvider value={inner}>
                <SurfaceContext.Provider value={surface}>
                  <TitleAnchorContext.Provider value={setContentAnchor}>
                    <TitleHeadingContext.Provider
                      value={{
                        setRef: setHeading,
                        onLayout:
                          Platform.OS === 'ios'
                            ? nativeTitle.onTitleLayout
                            : undefined,
                      }}
                    >
                      <TitleContentContext.Provider value={contentRoot}>
                        <View
                          ref={contentRoot}
                          onLayout={onContentLayout}
                          style={{
                            gap: regular
                              ? rhythmRegular.section
                              : rhythm.section,
                            ...(centred
                              ? {
                                  flexGrow: 1,
                                  justifyContent: 'center' as const,
                                }
                              : {}),
                          }}
                        >
                          {bar ? (
                            // The record starts just under its pane actions,
                            // not a section gap below them (build 61 Bills).
                            <View
                              testID="screen-pane-bar"
                              style={{
                                marginBottom:
                                  rhythm.tight * 2 -
                                  (regular
                                    ? rhythmRegular.section
                                    : rhythm.section),
                              }}
                            >
                              {bar}
                            </View>
                          ) : null}
                          {androidRoot.title}
                          {pinned && !pinnedHere ? pinned : null}
                          <ScreenSectionGapContext.Provider
                            value={
                              regular ? rhythmRegular.section : rhythm.section
                            }
                          >
                            <ScreenGutterContext.Provider value={gutter}>
                              <ColumnMarginContext.Provider
                                value={content.paddingHorizontal}
                              >
                                {anchorHeadings(withOffline(children, offline))}
                              </ColumnMarginContext.Provider>
                            </ScreenGutterContext.Provider>
                          </ScreenSectionGapContext.Provider>
                        </View>
                      </TitleContentContext.Provider>
                    </TitleHeadingContext.Provider>
                  </TitleAnchorContext.Provider>
                </SurfaceContext.Provider>
              </RegionProvider>
            </PageScroll>
            {barFade ? (
              <ClearBarFade
                y={fadeScroll.y}
                bottom={headerBottom}
                ground={ground}
                restTop={restTop}
                tail={pinnedHere ? 0 : undefined}
              />
            ) : null}
          </PinnedAtTopContext.Provider>
        </PinnedRestContext.Provider>
      </SidebarSafe>
    </StatePageProvider>
  );
}

/**
 * Fabric preserves the offset during a gesture, even when content collapses.
 * Repair only a changed scroll range, leaving pull-to-refresh and ordinary
 * rubber-banding to UIKit. Keep repairing late momentum events until the
 * native view acknowledges an offset inside the new range.
 */
function useScrollBounds(
  enabled: boolean,
  forwardedRef: Ref<ScrollView> | undefined,
) {
  const scroll = useRef<ScrollView | null>(null);
  const metrics = useRef({
    height: null as number | null,
    viewport: 0,
    y: 0,
    top: 0,
    bottom: 0,
    changed: false,
  });
  useImperativeHandle(
    enabled ? forwardedRef : undefined,
    () => scroll.current!,
    [],
  );
  const clamp = () => {
    const m = metrics.current;
    if (!enabled || !m.changed || m.height === null || m.viewport <= 0) return;
    const end = Math.max(-m.top, m.height - m.viewport + m.bottom);
    // Never cancel a pull or force a reader further down the page.
    if (m.y > end) scroll.current?.scrollTo({ y: end, animated: false });
  };
  return {
    ref: scroll,
    onContentSizeChange: (_width: number, height: number) => {
      const m = metrics.current;
      if (m.height === null || height < m.height) m.changed = true;
      m.height = height;
      clamp();
    },
    onLayout: (event: LayoutChangeEvent) => {
      const m = metrics.current;
      if (event.nativeEvent.layout.height > m.viewport) m.changed = true;
      m.viewport = event.nativeEvent.layout.height;
      clamp();
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const m = metrics.current;
      const { contentOffset, contentInset, layoutMeasurement } =
        event.nativeEvent;
      m.y = contentOffset.y;
      m.top = contentInset.top;
      m.bottom = contentInset.bottom;
      m.viewport = layoutMeasurement.height;
      if (
        m.height !== null &&
        m.y <= Math.max(-m.top, m.height - m.viewport + m.bottom)
      )
        m.changed = false;
      clamp();
    },
  };
}

/** The form owns keyboard space; UIKit retains navigation/tab insets. */
export function KeyboardStableScreen({
  testID,
  children,
  refreshControl,
  keyboardTarget,
  scrollRef,
  onScroll,
  column = 'readable',
}: {
  testID?: string;
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  keyboardTarget: RefObject<View | null>;
  scrollRef?: RefObject<ScrollView | null>;
  /** The scroll offset, for a screen that scrolls a row into view itself. */
  onScroll?: (y: number) => void;
  column?: keyof typeof columns;
}) {
  const styles = useStyles();

  const ownScroll = useRef<ScrollView>(null);
  const scroll = scrollRef ?? ownScroll;
  const keyboard = useStableKeyboard(scroll, keyboardTarget);
  const { onLayout, content, inner, bar } = useScreenColumn(column);
  const clearance = useFloatingBarClearance();
  useRefreshCommand(
    refreshControl?.props.onRefresh,
    !!refreshControl?.props.refreshing,
  );
  return (
    <StatePageProvider refreshing={!!refreshControl?.props.refreshing}>
      <SidebarSafe style={styles.screen}>
        <ScrollView
          ref={scroll}
          testID={testID}
          style={styles.screen}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={false}
          scrollToOverflowEnabled
          keyboardDismissMode="on-drag"
          refreshControl={refreshControl}
          contentContainerStyle={[
            styles.content,
            content,
            keyboard.contentStyle,
            // The last block ends above the floating Today and Search buttons.
            clearance
              ? {
                  paddingBottom:
                    keyboard.contentStyle.paddingBottom + clearance,
                }
              : null,
          ]}
          onLayout={(event) => {
            onLayout(event);
            keyboard.onLayout(event);
          }}
          onScroll={(event) => {
            keyboard.onScroll(event);
            onScroll?.(event.nativeEvent.contentOffset.y);
          }}
          scrollEventThrottle={16}
        >
          <RegionProvider value={inner}>
            {bar}
            <ColumnMarginContext.Provider value={content.paddingHorizontal}>
              {children}
            </ColumnMarginContext.Provider>
          </RegionProvider>
        </ScrollView>
      </SidebarSafe>
    </StatePageProvider>
  );
}

/** Vertical spacing for related items (16pt by default). */
export function Group({
  gap = rhythm.block,
  style,
  ...props
}: ViewProps & { gap?: number }) {
  return <View {...props} style={[{ gap }, style]} />;
}

export type SectionAction = {
  label?: string;
  accessibilityLabel: string;
  href?: Href;
  onPress?: () => void;
  testID?: string;
};
/** A section jump measures the heading text, including its inset within the row. */
export const SectionHeadingLayoutContext = createContext<
  ((testID: string, event: LayoutChangeEvent) => void) | null
>(null);

export function SectionHeader({
  title,
  action,
  accessory,
  testID,
  level = 2,
  compact = false,
  gloss,
}: {
  title: string;
  /**
   * A glossary term id: its plain line sits under the heading for readers
   * with "Explain terms" on (design/gloss.tsx), and draws nothing otherwise.
   */
  gloss?: string;
  action?: SectionAction;
  /** Independent control beside the heading, wrapping only when it cannot fit. */
  accessory?: ReactNode;
  testID?: string;
  level?: 2 | 3;
  /** Today: the title owns the band; the action keeps its full target. */
  compact?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const [titleHeight, setTitleHeight] = useState<number>(
    textStyles.sectionTitle.lineHeight,
  );
  const titleMeasured = useRef(false);
  const headingLayout = useContext(SectionHeadingLayoutContext);
  const stacked = useAccessibilitySize();
  const glossEntry = useGlossEntry(gloss);
  const button = action ? (
    <Pressable
      accessibilityRole={action.href ? 'link' : 'button'}
      accessibilityLabel={action.accessibilityLabel}
      onPress={action.onPress}
      testID={action.testID}
      style={({ pressed }) => [
        styles.sectionAction,
        // Its row wraps at every size, so a long link wraps between words.
        styles.sectionActionWrapping,
        ...(compact && !stacked
          ? [{ marginVertical: -Math.max(0, minimumTarget - titleHeight) / 2 }]
          : []),
        pressed ? { backgroundColor: colors.sunken } : null,
      ]}
    >
      <Text wordSafe variant="strong" tone="link">
        {action.label ?? 'See all'}
      </Text>
    </Pressable>
  ) : null;
  // A heading never gives up width to its link or accessory: it keeps its
  // own width (up to the whole line, wrapping only between words), and
  // whatever is beside it moves under it when the two do not fit (a 300pt
  // pane: "Conversations" with "See all conversations"). At AX sizes the
  // heading and its action still share a row when both fit (sweep 1, 2.2).
  const wraps = !!accessory || !!action;
  const bandStyle = accessory
    ? styles.sectionHeadWrapping
    : stacked
      ? action
        ? styles.sectionHeadStackedWrapping
        : styles.sectionHeadStacked
      : wraps
        ? styles.sectionHeadWrapping
        : styles.sectionHead;
  const band = (
    <View
      style={
        // Stacked at AX sizes, the header keeps its own margin to the group.
        compact && !stacked
          ? [bandStyle, { minHeight: 0, marginBottom: 0 }]
          : bandStyle
      }
    >
      <Heading
        level={level}
        style={wraps ? styles.sectionHeadTitle : styles.grow}
        testID={testID}
        onLayout={
          compact || (headingLayout && testID)
            ? (event) => {
                // The height sets the action's margin, which moves the
                // title in its centred row, and a text frame can differ by a
                // pixel with where it sits. A change under a point is never
                // a different line count, and must not feed back.
                if (compact) {
                  const next = event.nativeEvent.layout.height;
                  const first = !titleMeasured.current;
                  titleMeasured.current = true;
                  setTitleHeight((height) =>
                    !first && Math.abs(next - height) < 1 ? height : next,
                  );
                }
                if (headingLayout && testID) headingLayout(testID, event);
              }
            : undefined
        }
      >
        {title}
      </Heading>
      {action?.href && button ? (
        <RowLink href={action.href}>{button}</RowLink>
      ) : (
        button
      )}
      {accessory ? (
        <View style={styles.sectionAccessory}>{accessory}</View>
      ) : null}
    </View>
  );
  if (!gloss || !glossEntry) return band;
  return (
    <View style={styles.sectionHeadGloss}>
      {band}
      <Gloss id={gloss} entry={glossEntry} />
    </View>
  );
}
/** Section boundaries use space and a heading. */
export function Section({
  title,
  action,
  children,
  testID,
  headingTestID,
  gloss,
}: {
  title?: string;
  /** A glossary term id for the heading's plain line (`SectionHeader`). */
  gloss?: string;
  action?: SectionAction | ReactNode;
  children: ReactNode;
  testID?: string;
  headingTestID?: string;
}) {
  const styles = useStyles();

  const isAction =
    action &&
    typeof action === 'object' &&
    !isValidElement(action) &&
    'accessibilityLabel' in action;
  return (
    <View testID={testID} style={styles.section}>
      {title ? (
        <SectionHeader
          title={title}
          action={isAction ? (action as SectionAction) : undefined}
          testID={headingTestID}
          gloss={gloss}
        />
      ) : null}
      {action && !isAction ? (action as ReactNode) : null}
      <SourceSection>{children}</SourceSection>
    </View>
  );
}
const InGroup = createContext(false);
type RowKey = string | number;
function InsetRow({
  id,
  children,
  separator,
  clear,
  grouped,
  onSelected,
}: {
  id: RowKey;
  children: ReactNode;
  separator: boolean;
  /** The rule touches the selected split row: keep its space, draw nothing. */
  clear: boolean;
  grouped: boolean;
  onSelected: (id: RowKey, selected: boolean) => void;
}) {
  const colors = useColors();

  const [inset, setInset] = useState(16);
  const report = useCallback(
    (selected: boolean) => onSelected(id, selected),
    [id, onSelected],
  );
  return (
    <View>
      {separator ? (
        <View
          testID="inset-group-separator"
          style={{
            marginLeft: grouped ? inset : 0,
            height: hairline,
            backgroundColor: clear ? 'transparent' : colors.dividerSubtle,
          }}
        />
      ) : null}
      <View style={grouped ? { paddingHorizontal: 16 } : undefined}>
        <RowInsetContext.Provider value={setInset}>
          <RowCellInsetContext.Provider value={grouped ? 16 : 0}>
            <RowSelectedContext.Provider value={report}>
              {children}
            </RowSelectedContext.Provider>
          </RowCellInsetContext.Provider>
        </RowInsetContext.Provider>
      </View>
    </View>
  );
}
/** A short group of rows. Its surface comes from the enclosing Screen. */
export function InsetGroup({
  header,
  footer,
  children,
  testID,
}: {
  header?: string;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const styles = useStyles();

  const nested = useContext(InGroup);
  const inCard = useInCard();
  const surface = useContext(SurfaceContext);
  const rows = Children.toArray(children);
  const keys = rows.map((row, index) =>
    isValidElement(row) ? (row.key ?? index) : index,
  );
  // The selected split row's key (rows report it through useRowSelected):
  // the rules above and below it clear, as iOS draws a selected cell.
  const [selected, setSelected] = useState<ReadonlySet<RowKey>>(
    () => new Set(),
  );
  const onSelected = useCallback(
    (id: RowKey, on: boolean) =>
      setSelected((current) => {
        if (current.has(id) === on) return current;
        const next = new Set(current);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  const grouped = surface === 'sunken' && designFlags.groupedSurfaces;
  if (__DEV__ && (nested || inCard))
    console.warn(
      'InsetGroup is for a short list of rows, never inside a card or another group.',
    );
  return (
    <View testID={testID}>
      {header ? (
        <Text
          wordSafe
          variant="groupHeader"
          // A grouped list's section header, as UIKit's has the header trait.
          accessibilityRole="header"
          style={{ marginBottom: rhythm.groupHeader }}
        >
          {header}
        </Text>
      ) : null}
      <View style={grouped ? styles.insetGroup : undefined}>
        <InGroup.Provider value>
          <SurfaceContext.Provider value={grouped ? 'raised' : surface}>
            {rows.map((row, index) => (
              <InsetRow
                key={keys[index]}
                id={keys[index]!}
                separator={index > 0}
                clear={
                  selected.has(keys[index]!) ||
                  (index > 0 && selected.has(keys[index - 1]!))
                }
                grouped={grouped}
                onSelected={onSelected}
              >
                {row}
              </InsetRow>
            ))}
          </SurfaceContext.Provider>
        </InGroup.Provider>
      </View>
      {footer ? (
        <View style={{ marginTop: rhythm.tight }}>
          {typeof footer === 'string' ? (
            <Text wordSafe variant="footnote">
              {footer}
            </Text>
          ) : (
            footer
          )}
        </View>
      ) : null}
    </View>
  );
}

/** The shell lane installs its fading title renderer using this bridge. */
export type TitleScrollHandler = (
  y: number,
  anchorBottom: number | null,
) => void;
export const ScreenTitleContext = createContext<
  ((title: string) => TitleScrollHandler) | null
>(null);
export const TitleAnchorContext = createContext<
  ((bottom: number) => void) | null
>(null);
export const TitleContentContext = createContext<RefObject<View | null> | null>(
  null,
);
const TitleHeadingContext = createContext<{
  setRef: (node: View | null) => void;
  onLayout: ViewProps['onLayout'];
} | null>(null);
export function TitleAnchor({ children }: { children: ReactNode }) {
  const report = useContext(TitleAnchorContext);
  const content = useContext(TitleContentContext);
  const anchor = useRef<View>(null);
  const heading = useContext(TitleHeadingContext);
  const setHeading = heading?.setRef;
  const setAnchor = useCallback(
    (node: View | null) => {
      anchor.current = node;
      setHeading?.(node);
    },
    [setHeading],
  );
  return (
    <View
      ref={setAnchor}
      collapsable={false}
      onLayout={(event) => {
        heading?.onLayout?.(event);
        const fallback = () =>
          report?.(
            event.nativeEvent.layout.y + event.nativeEvent.layout.height,
          );
        if (anchor.current && content?.current)
          anchor.current.measureLayout(
            content.current,
            (_x, y, _width, height) => report?.(y + height + rhythm.block),
            fallback,
          );
        else fallback();
      }}
    >
      {children}
    </View>
  );
}
/** Marks the date or page heading that precedes the page's offline line. */
export function ScreenHeader({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
const offlineSymbol = 'wifi.slash';
function withOffline(
  children: ReactNode,
  offline: { savedAt: DateInput | null } | null | undefined,
) {
  if (!offline) return children;
  const items = Children.toArray(children);
  let index = 0;
  while (index < items.length) {
    const item = items[index];
    if (
      !isValidElement<{ screenHeader?: boolean }>(item) ||
      (item.type !== ScreenHeader && !item.props.screenHeader)
    )
      break;
    index++;
  }
  items.splice(
    index,
    0,
    <View
      key="screen-offline"
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: rhythm.tight,
      }}
    >
      <Icon name={offlineSymbol} size={15} maxScale={1.5} tone="inkSoft" />
      <Text wordSafe variant="secondary" style={{ flexShrink: 1 }}>
        {offline.savedAt === null
          ? 'You’re offline.'
          : copy.offline(offline.savedAt)}
      </Text>
    </View>,
  );
  return items;
}
// Also handle the existing direct Heading children while Heading adopts the context.
function anchorHeadings(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement<{ level?: number; children?: ReactNode }>(child))
      return child;
    if (child.type === Heading && child.props.level === 1)
      return <TitleAnchor>{child}</TitleAnchor>;
    if (
      typeof child.type === 'string' ||
      child.type === View ||
      child.type === Group
    )
      return cloneElement(
        child,
        undefined,
        anchorHeadings(child.props.children),
      );
    return child;
  });
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    stuck: { zIndex: 10 },
    fillPinned: { flex: 1 },
    content: {
      paddingHorizontal: layout.screenMargin,
      paddingTop: rhythm.block,
      paddingBottom: rhythm.section,
      gap: layout.sectionGap,
    },
    section: { gap: rhythm.heading },
    sectionAction: {
      minHeight: minimumTarget,
      justifyContent: 'center',
      borderRadius: radii.thumb,
      borderCurve: 'continuous',
    },
    // On its own line, a long link wraps between words inside the column.
    sectionActionWrapping: { maxWidth: '100%', flexShrink: 1 },
    insetGroup: {
      backgroundColor: colors.raised,
      borderRadius: radii.container,
      borderCurve: 'continuous',
      overflow: 'hidden',
      // An inset outline separates white cards from paper without moving rows.
      outlineWidth: hairline,
      outlineOffset: -hairline,
      outlineStyle: 'solid',
      outlineColor: colors.raisedOutline,
    },
    sectionHead: {
      minHeight: minimumTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: rhythm.tight,
    },
    sectionHeadStacked: {
      gap: rhythm.line,
      marginBottom: rhythm.heading - rhythm.block,
    },
    sectionHeadStackedWrapping: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: rhythm.tight,
      rowGap: rhythm.line,
      marginBottom: rhythm.heading - rhythm.block,
    },
    sectionHeadWrapping: {
      minHeight: minimumTarget,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: rhythm.tight,
    },
    sectionHeadTitle: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
    sectionHeadGloss: { gap: rhythm.line },
    sectionAccessory: {
      marginLeft: 'auto',
      maxWidth: '100%',
      paddingVertical: rhythm.tight,
    },
    grow: { flexGrow: 1, flexShrink: 1 },
  }),
);
