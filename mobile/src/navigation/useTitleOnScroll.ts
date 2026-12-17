import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  Text as NativeText,
  View as NativeView,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type Text,
  type View,
} from 'react-native';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import { useSafeSetOptions } from './preview';
import { useNamedBackTitle } from './useNamedBackOptions';
import { BAR_FADE_RAMP } from '../design/bar-fade';
import { useHeaderBottom } from '../design/useHeaderBottom';
import { useReduceMotionSetting } from '../design/accessibility';
import { isAccessibilityCategory, motion, textStyles } from '../design/tokens';
import { useColors } from '../design/use-colors';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useVerticalBarEdge } from '../../modules/opax-root-bar';
import { useAdaptiveDevice } from '../design/adaptive';

/** H1 bottom edge in the scroll content's coordinates. Screen provides this. */
export const TitleAnchorContext = createContext<
  ((bottom: number) => void) | null
>(null);

// Mirrors the existing inline navigation ramp (17 pt to 23 pt). The device
// reviewer must confirm this cap at AX5; this lane never boots a simulator.
export const inlineTitleScaleCap = 23 / 17;
/**
 * At accessibility sizes UIKit draws each bar item's symbol larger: the
 * share and More pair measured 114 pt at AX3 against 103 pt at Large
 * (sweep 1, light-ax3/s1-person-02). Each trailing item reserves this
 * much more.
 */
export const barItemGrowthAX = 6;
/**
 * UIKit sets a title view that fits 12.7 pt after the back button and at
 * least 9.3 pt before the trailing items (measured at AX3). One wider than
 * that span is pinned to the trailing side and runs left over the back
 * button: 5 pt clear at AX3 with a 205 pt view. At AX sizes the title
 * gives up this much more room, so the view fits the span and keeps 8 pt
 * or more on each side.
 */
export const barTitleClearanceAX = 8;
/**
 * The widest a bar title may be between the bar's items: iOS 26
 * draws each item as a 44 pt glass circle 16 pt from the edge, and a group
 * adds 60 pt an item. A React title view is laid out by Yoga, not UIKit, so
 * nothing else stops its text running under the items (bills-07). On wide
 * windows (iPad) the stack can be narrower than the window, so it keeps to
 * half the window. A known back name reserves its own pill width, allowing
 * UIKit to place the title off-centre between unequal groups.
 */
export function barTitleWidth(
  windowWidth: number,
  trailing = 2,
  trailingWidth?: number,
  backTitle?: string,
  measuredBackWidth?: number,
  /** Extra width per trailing symbol item: `barItemGrowthAX` at AX sizes. */
  itemGrowth = 0,
): number {
  const items =
    trailingWidth ??
    44 + 60 * Math.max(0, trailing - 1) + itemGrowth * Math.max(0, trailing);
  if (backTitle === '') {
    const room = Math.max(0, windowWidth - (16 + 44 + 8) - (16 + items + 8));
    return windowWidth >= 600 ? Math.min(room, windowWidth / 2) : room;
  }
  if (backTitle) {
    const leadingReserve = 16 + 48 + (measuredBackWidth ?? 0) + 20;
    const trailingReserve = 16 + items + 20;
    const room = Math.max(0, windowWidth - leadingReserve - trailingReserve);
    return windowWidth >= 600 ? Math.min(room, windowWidth / 2) : room;
  }
  if (trailingWidth !== undefined) {
    // A text pill needs its actual width, not the circle estimate below.
    // Reserve a short named back button (100 pt), the two 16 pt margins
    // and an 8 pt gap on either side of the title. UIKit can place this
    // title off-centre between the unequal leading and trailing groups.
    const room = Math.max(0, windowWidth - 100 - trailingWidth - 2 * (16 + 8));
    return windowWidth >= 600 ? Math.min(room, windowWidth / 2) : room;
  }
  const side =
    16 + 44 + 60 * Math.max(0, trailing - 1) + itemGrowth * trailing + 8;
  const room = Math.max(0, windowWidth - 2 * side);
  return windowWidth >= 600 ? Math.min(room, windowWidth / 2) : room;
}

/** Kept free before the trailing reserve: wider phones may set wider bar margins. */
export const barTitleShiftSpare = 4;
/** A title's drawn width above Large: its Large width scaled, within its room. */
export function drawnTextWidth(
  large: number | undefined,
  fontScale: number,
  room: number,
): number | undefined {
  if (large === undefined) return undefined;
  return Math.min(room, large * Math.min(fontScale, inlineTitleScaleCap));
}
/**
 * How far to move a title right so its text sits on the bar's centre line,
 * beside the back button's collapsed circle. On iOS 26 UIKit sets the title
 * view, as wide as its text, at the leading end of the span between the bar
 * groups: 72 pt from the edge (the circle's 16 + 44, and 12), not centred in
 * it (device capture, 26.3: a 143 pt title spanned 73 to 216 on a 402 pt
 * phone). The move puts the text's centre on the bar's, and stops where its
 * edge meets the trailing group's reserve (16 pt in, the items, 8 pt gap),
 * so a wide title moves less, and one that fills the span not at all.
 *
 * That is only where the title cannot sit on the centre line with room to
 * spare. One that can, UIKit centres itself, and moving it as well carried
 * it under Share: "Grayndler" (80 pt), reached from a profile whose long
 * back name collapses the back button, was drawn 86 pt right of centre
 * with "Gray" beside the button (build 83 sweep; the same on 26.3 with
 * every pushed bar clear, where a 137 pt title beside one item was centred
 * by UIKit too). So a title whose centred edge clears the trailing items
 * by more than `barTitleCentredGap` is not moved.
 */
/**
 * UIKit centres a title only while more than this is left between its
 * centred edge and the trailing items (pt). From three cases on 26.3. Set
 * at the leading end: a 143 pt name 9.5 pt short of Share at the default
 * size, and at AX3 an 85 pt name drawn at 114 pt, 12 pt short of the larger
 * items (it was left of centre until it was moved: build 77). Centred by
 * UIKit: an 80 pt title 41 pt short. Nothing is measured between 12 and
 * 41, so the line is drawn at the largest gap known to be at the leading
 * end: a title with more room than that is never moved, and if UIKit set
 * it at the leading end after all it is off-centre, never under a button.
 */
export const barTitleCentredGap = 12;
export function barTitleShift({
  active,
  width,
  text,
  trailing = 2,
  trailingWidth,
  growth = 0,
}: {
  active: boolean;
  width: number;
  text: number | undefined;
  trailing?: number;
  trailingWidth?: number;
  growth?: number;
}): number {
  if (!active || !text || (trailing <= 0 && trailingWidth === undefined))
    return 0;
  const items =
    trailingWidth ??
    44 + 60 * Math.max(0, trailing - 1) + growth * Math.max(0, trailing);
  // UIKit centres this one itself: no move.
  if (width / 2 + text / 2 + barTitleCentredGap < width - 16 - items) return 0;
  const start = 16 + 44 + 12;
  // The 72 pt start is from a 402 pt phone; a wider one may set its bar
  // margins a few points wider, so keep that much spare before the reserve.
  const end = width - (16 + items + 8) - barTitleShiftSpare;
  const toCentre = width / 2 - (start + text / 2);
  const room = end - (start + text);
  return Math.floor(Math.max(0, Math.min(toCentre, room)));
}

/**
 * The widest a bar title may be and still sit on the bar's centre line:
 * the bar less its wider side, twice. `barTitleWidth` is the span between
 * the items, which is lopsided whenever the trailing items outweigh the back
 * button; UIKit centres a title view only while it fits this narrower width
 * and otherwise pushes it against the nearer group (18.4 at AX3: a 184 pt
 * name ran to 9 pt from Share, 13 pt left of centre).
 */
export function barTitleCentredWidth(
  windowWidth: number,
  trailing = 2,
  trailingWidth?: number,
  backTitle?: string,
  measuredBackWidth?: number,
  itemGrowth = 0,
): number {
  const items =
    trailingWidth ??
    44 + 60 * Math.max(0, trailing - 1) + itemGrowth * Math.max(0, trailing);
  // The same reserves as barTitleWidth, side by side.
  const [leading, trailingSide] =
    backTitle === ''
      ? [16 + 44 + 8, 16 + items + 8]
      : backTitle
        ? [16 + 48 + (measuredBackWidth ?? 0) + 20, 16 + items + 20]
        : trailingWidth !== undefined
          ? [100 + 16 + 8, trailingWidth + 16 + 8]
          : [16 + items + 8, 16 + items + 8];
  const room = Math.max(0, windowWidth - 2 * Math.max(leading, trailingSide));
  return windowWidth >= 600 ? Math.min(room, windowWidth / 2) : room;
}

/**
 * The width a title above the Large size is drawn in. It may grow with the
 * text size only while it stays centred; past that it shrinks back towards
 * its Large width (`large`, as the probes measure it), where it sits exactly
 * as it does at Large. Never wider than the span between the items (`room`).
 */
export function barTitleDrawnWidth(
  room: number,
  centred: number,
  large: number | undefined,
): number {
  if (large === undefined) return room;
  // One point over the measured advance, so the smallest size never clips.
  return Math.min(room, Math.max(centred, Math.ceil(large) + 1));
}

/** Useful alternatives, measured by native Text in the bar's own font. */
export function barTitleCandidates(title: string, person = false): string[] {
  const words = title.trim().split(/\s+/);
  if (person) return [...new Set([title, words.at(-1)!])];
  return [
    title,
    ...Array.from(
      { length: Math.max(0, words.length - 2) },
      (_, index) => `${words.slice(0, words.length - 1 - index).join(' ')}…`,
    ),
  ];
}

/** Full subject first, then the back name, then a useful whole-word cut. */
export function retreatBarTitle(
  title: string,
  namedRoom: number,
  minimalRoom: number,
  measure: (text: string) => number | undefined,
  person = false,
): { text: string | null; mode: 'default' | 'minimal'; room: number } {
  const fits = (text: string, room: number) => {
    const width = measure(text);
    return width !== undefined && width <= room;
  };
  if (fits(title, namedRoom))
    return { text: title, mode: 'default', room: namedRoom };
  if (fits(title, minimalRoom))
    return { text: title, mode: 'minimal', room: minimalRoom };
  const text =
    barTitleCandidates(title, person)
      .slice(1)
      .find((candidate) => fits(candidate, minimalRoom)) ?? null;
  return { text, mode: 'minimal', room: minimalRoom };
}

/**
 * Keep the subject laid out from the first frame for react-native-screens.
 * Hidden horizontal probes give native font advances without truncation,
 * including Dynamic Type and Bold Text. A measurement belongs to its title
 * and type size, so a resize or a new subject cannot reuse stale advances.
 */
export function BarTitle({
  title,
  shown,
  trailing = 2,
  trailingWidth,
  backTitle,
  person = false,
}: {
  title: string;
  shown: boolean;
  trailing?: number;
  trailingWidth?: number;
  backTitle?: string;
  person?: boolean;
}) {
  const colors = useColors();

  const reduceMotion = useReduceMotionSetting();
  const setOptions = useSafeSetOptions();
  const { width, fontScale } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  const adaptive = useAdaptiveDevice();
  const safeWidth =
    adaptive || insets?.left !== insets?.right
      ? width - (insets?.left ?? 0) - (insets?.right ?? 0)
      : width;
  // At AX sizes the bar's own text keeps its Large size while this title
  // follows the inline ramp to 23 pt. Choose the retreat at the Large size,
  // as every other size does, and let the drawn title shrink back towards
  // it to fit: a title that fits at Large is shown at AX3 (sweep 1, 2.6).
  const ax = isAccessibilityCategory(fontScale);
  // The bar's items are already larger at the sizes between Large and the
  // accessibility sizes (26.3 at xxxLarge: Share's pill starts 11 pt
  // earlier), so their larger size is reserved at any size above Large.
  const growth = fontScale > 1 ? barItemGrowthAX : 0;
  const clearance = ax ? barTitleClearanceAX : 0;
  const key = `${title}:${backTitle}:${fontScale}`;
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const measured = (text: string) => metrics[`${key}:${text}`];
  const candidates = barTitleCandidates(title, person);
  const backWidth = metrics[`${key}:back`];
  const ready =
    candidates.every((text) => measured(text) !== undefined) &&
    (!backTitle || backWidth !== undefined);
  const namedRoom = Math.max(
    0,
    barTitleWidth(
      safeWidth,
      trailing,
      trailingWidth,
      backTitle,
      backWidth,
      growth,
    ) - clearance,
  );
  const [measurement, setMeasurement] = useState({
    key,
    shown,
    expired: false,
    room: namedRoom,
  });
  // Invalidate an earlier wait before rendering a new title or reveal.
  if (measurement.key !== key || measurement.shown !== shown)
    setMeasurement({
      key,
      shown,
      // Keep the outgoing title available throughout its existing fade.
      expired: measurement.key === key && !shown && measurement.expired,
      room:
        measurement.key === key && !shown && measurement.expired
          ? measurement.room
          : namedRoom,
    });
  useEffect(() => {
    if (!measurement.shown || ready || measurement.expired) return;
    // Native text layout can fail to report. Keep the previous full,
    // tail-truncated title available once the heading has left the content.
    const timeout = setTimeout(
      () =>
        setMeasurement((current) =>
          current === measurement ? { ...current, expired: true } : current,
        ),
      300,
    );
    return () => clearTimeout(timeout);
  }, [measurement, ready]);
  // Once visible, keep the full fallback and its room for this reveal.
  // Late native measurements take effect after the heading returns.
  const fallback = measurement.expired;
  const minimalRoom = Math.max(
    0,
    barTitleWidth(safeWidth, trailing, trailingWidth, '', undefined, growth) -
      clearance,
  );
  const retreat = retreatBarTitle(
    title,
    namedRoom,
    minimalRoom,
    measured,
    person,
  );
  const fits = fallback || (ready && retreat.text !== null);
  const drawn = shown && ready && !fallback ? (retreat.text ?? title) : title;
  const minimal = ready && shown && retreat.mode === 'minimal';
  const visible = shown && fits;
  const backMode = fallback ? 'default' : retreat.mode;
  const [opacity] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    if (Platform.OS === 'ios' && (ready || fallback))
      setOptions({
        headerBackButtonDisplayMode: shown ? backMode : 'default',
      });
  }, [setOptions, ready, fallback, shown, backMode]);
  useEffect(() => {
    if (reduceMotion !== false) {
      opacity.setValue(visible ? 1 : 0);
      return;
    }
    const fade = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: motion.duration.crossfade,
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [visible, reduceMotion, opacity]);
  const {
    dynamicTypeRamp: _ramp,
    tabular: _tabular,
    ...style
  } = textStyles.inlineTitle;
  const measure =
    (text: string) =>
    (event: { nativeEvent: { lines: { width: number }[] } }) => {
      const line = event.nativeEvent.lines[0];
      if (!line || !Number.isFinite(line.width) || line.width <= 0) return;
      setMetrics((old) =>
        old[`${key}:${text}`] === line.width
          ? old
          : { ...old, [`${key}:${text}`]: line.width },
      );
    };
  const room = fallback
    ? measurement.room
    : ready && shown
      ? retreat.room
      : namedRoom;
  const shrink = fontScale > 1 && !fallback;
  // Above Large the title is drawn larger than the retreat measured it. It
  // takes that extra size only while it still centres in the bar.
  const drawnRoom = shrink
    ? barTitleDrawnWidth(
        room,
        Math.max(
          0,
          barTitleCentredWidth(
            safeWidth,
            trailing,
            trailingWidth,
            minimal ? '' : backTitle,
            minimal ? undefined : backWidth,
            growth,
          ) - clearance,
        ),
        measured(drawn),
      )
    : room;
  // Beside the collapsed back button on iOS 26 UIKit sets the title view at
  // the leading end of the span between the bar groups, not on the bar's
  // centre line. Where it sits is known from the same figures barTitleWidth
  // uses (see barTitleShift): no measuring, no timers. The text is moved onto
  // the centre line only as far as keeps its edge short of the trailing
  // reserve, so it never goes under Share. It is let go as the title hides,
  // before the back button expands. 18.4 centres a fitting title and the
  // Duo's rail has no items on the bar: no shift there.
  const shift = barTitleShift({
    active:
      Platform.OS === 'ios' &&
      Number.parseInt(String(Platform.Version), 10) >= 26 &&
      minimal &&
      !fallback &&
      trailing > 0 &&
      trailingWidth !== 0 &&
      safeWidth < 600,
    width: safeWidth,
    // The view hugs the text as it is drawn: above Large that is wider than
    // the probes measure it (they stay at the Large size), up to drawnRoom.
    text: shrink
      ? drawnTextWidth(measured(drawn), fontScale, drawnRoom)
      : measured(drawn),
    trailing,
    trailingWidth,
    growth,
  });
  return createElement(
    NativeView,
    {
      // It has no action: where it is shifted it may reach over Share.
      pointerEvents: 'none',
      style: {
        maxWidth: drawnRoom,
        ...(shift ? { transform: [{ translateX: shift }] } : {}),
      },
    },
    createElement(
      Animated.Text,
      {
        numberOfLines: 1,
        // Fabric only shrinks text it sees truncated, and a clipped line
        // never reads as truncated: above Large the tail mode lets
        // adjustsFontSizeToFit find the overflow (sweep 1, 2.6).
        ellipsizeMode: fallback || shrink ? 'tail' : 'clip',
        maxFontSizeMultiplier: inlineTitleScaleCap,
        // Above Large, shrink towards the Large size the retreat measured.
        ...(shrink
          ? {
              adjustsFontSizeToFit: true,
              minimumFontScale: 1 / inlineTitleScaleCap,
            }
          : {}),
        accessibilityLabel: title,
        accessibilityElementsHidden: !visible,
        importantForAccessibility: visible ? 'auto' : 'no-hide-descendants',
        testID: 'bar-title',
        style: [
          style,
          {
            color: colors.ink,
            opacity: fits ? opacity : 0,
            maxWidth: drawnRoom,
          },
        ],
      },
      drawn,
    ),
    createElement(
      ScrollView,
      {
        horizontal: true,
        testID: 'bar-title-probes',
        scrollEnabled: false,
        pointerEvents: 'none',
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
        style: {
          position: 'absolute',
          width: safeWidth,
          opacity: 0,
        },
      },
      ...candidates.map((text) =>
        createElement(
          NativeText,
          {
            key: `${key}:${text}`,
            testID: 'bar-title-probe',
            // The retreat is chosen at the Large size at every larger text
            // size. Not by maxFontSizeMultiplier: RN's text measure cache
            // ignores it, and would hand these probes the drawn title's
            // layout (or the reverse). allowFontScaling is compared.
            ...(fontScale > 1
              ? { allowFontScaling: false }
              : { maxFontSizeMultiplier: inlineTitleScaleCap }),
            style,
            onTextLayout: measure(text),
          },
          text,
        ),
      ),
      backTitle
        ? createElement(
            NativeText,
            {
              key: `${key}:back`,
              testID: 'bar-back-probe',
              style: {
                fontSize: textStyles.inlineTitle.fontSize,
                fontWeight: '400',
              },
              onTextLayout: measure('back'),
            },
            backTitle,
          )
        : null,
    ),
  );
}

/**
 * A route's bar before its subject's title is known: an empty title view.
 * `headerTitle: ''` would also blank the route's `title`, which UIKit reads
 * for the next screen's back button (records-01, bills-15), and leaving it
 * unset draws the route title as a string at once.
 */
export function emptyBarTitle() {
  return createElement(EmptyBarTitle);
}

const {
  dynamicTypeRamp: _emptyRamp,
  tabular: _emptyTabular,
  ...emptyTitleStyle
} = textStyles.inlineTitle;

/**
 * Beside a vertical bar (the closed iPhone Duo) UIKit sizes the title band
 * to the title view: an empty view left the header 24 pt tall, and the page
 * dropped 58 pt when its title was installed (a profile opened on its
 * skeleton, build 82). There the empty title holds one hidden line of the
 * title's own text style, so the band is its final height from the first
 * frame. Elsewhere the bar's height does not follow the title view.
 */
function EmptyBarTitle() {
  const rail = useVerticalBarEdge() !== 'unspecified';
  return rail && Platform.OS === 'ios'
    ? createElement(
        NativeText,
        {
          numberOfLines: 1,
          maxFontSizeMultiplier: inlineTitleScaleCap,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          testID: 'bar-title-empty',
          style: [emptyTitleStyle, { opacity: 0 }],
        },
        '\u00a0',
      )
    : createElement(NativeView, {
        style: { width: 0, height: 0 },
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      });
}

type TitleRef = RefObject<View | Text | null>;
/**
 * Use the H1's ref outside Screen. Wire onTitleLayout and onScroll to the
 * non-collapsible title wrapper and scrolling view. iOS compares the heading's
 * measured window midpoint with the native header, including Screen.barTitle
 * via TitleAnchor. Content anchors remain available for Android adapters.
 */
export function useTitleOnScroll(
  ref: TitleRef | null,
  title?: string,
  {
    trailing = 2,
    trailingWidth,
    routeTitle = title,
    backTitle: backTitleOverride,
  }: {
    trailing?: number;
    trailingWidth?: number;
    routeTitle?: string;
    /** Must match an explicit headerBackTitle installed by the caller. */
    backTitle?: string;
  } = {},
) {
  const setOptions = useSafeSetOptions();
  const namedBackTitle = useNamedBackTitle();
  const person = useContext(NavigationRouteContext)?.name === 'person/[slug]';
  const backTitle =
    Platform.OS === 'ios' ? (backTitleOverride ?? namedBackTitle) : undefined;
  const headerHeight = useHeaderBottom();
  // The iPhone Duo's side rail (b67): the status bar, tabs and bar items sit
  // on the vertical rail, and the title in a band at the top (24-82 pt on
  // the outer display, b65), whose bottom edge is the native header height.
  // A plain string title there sat above the page's own heading at rest (the
  // double title), so the rail takes the iPhone path: hidden while the
  // heading is on screen, faded in once it has gone under the bar. The band
  // stays as the page scrolls (native minimization disabled; UIKit folded it away
  // before), so the title shows there as on iPhone. The band keeps no room
  // for items, which are on the rail.
  const verticalBar = useVerticalBarEdge() !== 'unspecified';
  const barTrailingWidth = verticalBar ? 0 : trailingWidth;
  const safeTop = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const [anchor, setAnchor] = useState<number | null>(null);
  const shown = useRef(false);
  const offset = useRef(0);
  const hasScrolled = useRef(false);
  const measurementRequest = useRef(0);
  const windowRef = Platform.OS === 'ios' && ref !== null;
  const installed = useRef(false);
  const setAnchorBottom = useCallback(
    (bottom: number) =>
      setAnchor((current) => (current === bottom ? current : bottom)),
    [],
  );
  const invalidateMeasurements = useCallback(() => {
    measurementRequest.current++;
  }, []);
  const updateShown = useCallback(
    (next: boolean) => {
      if (!title || next === shown.current) return;
      shown.current = next;
      setOptions(
        Platform.OS === 'android'
          ? { headerTitle: title }
          : {
              headerTitle: () =>
                createElement(BarTitle, {
                  title,
                  shown: next,
                  trailing,
                  trailingWidth: barTrailingWidth,
                  backTitle,
                  person,
                }),
            },
      );
    },
    [title, setOptions, trailing, barTrailingWidth, backTitle, person],
  );
  // On Duo the heading can start at 16 pt, entirely inside the 82 pt
  // title band. Hand back to the large heading as the top blur clears.
  // A list reports its own inset. Screen supplies just the offset.
  const topInset = useRef<number | undefined>(undefined);
  const returningToTop = useCallback(
    () =>
      verticalBar &&
      offset.current + (topInset.current ?? safeTop) < BAR_FADE_RAMP,
    [verticalBar, safeTop],
  );
  const measureHeading = useCallback(() => {
    const request = ++measurementRequest.current;
    // Invalidate the last measurement even when the virtualised heading
    // has not yet remounted. A late reply must not bring the title back.
    if (returningToTop()) {
      updateShown(false);
      return;
    }
    const node = ref?.current;
    // A virtualised heading can unmount above the viewport. Keep its
    // revealed title, and invalidate any response from the previous node.
    if (!node) return;
    node.measure((x, y, width, height, pageX, pageY) => {
      if (request !== measurementRequest.current || ref?.current !== node)
        return;
      if (
        ![x, y, width, height, pageX, pageY].every(Number.isFinite) ||
        height <= 0
      )
        return;
      // Hand over once the heading is mostly under the bar, at its midpoint. Short
      // pages may stop with their final line still visible. Fabric's native
      // measurement and JS offset can describe different frames, so compare
      // window coordinates only, with 1 pt slack.
      updateShown(pageY + height / 2 <= headerHeight + 1);
    });
  }, [ref, headerHeight, updateShown, returningToTop]);
  useLayoutEffect(() => {
    if (!title) return;
    if (!windowRef)
      shown.current =
        !returningToTop() &&
        anchor !== null &&
        offset.current + headerHeight > anchor;
    const visible = shown.current;
    setOptions({
      title: routeTitle,
      ...(Platform.OS === 'android'
        ? { headerTitle: title }
        : {
            headerTitle: () =>
              createElement(BarTitle, {
                title,
                shown: visible,
                trailing,
                trailingWidth: barTrailingWidth,
                backTitle,
                person,
              }),
          }),
    });
    installed.current = anchor !== null;
    if (windowRef && hasScrolled.current) measureHeading();
    // A response queued before a header/route change or unmount is stale.
    return invalidateMeasurements;
  }, [
    title,
    routeTitle,
    anchor,
    setOptions,
    headerHeight,
    trailing,
    barTrailingWidth,
    backTitle,
    person,
    windowRef,
    measureHeading,
    returningToTop,
    invalidateMeasurements,
  ]);
  const onScroll = useCallback(
    (event: number | NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current =
        typeof event === 'number' ? event : event.nativeEvent.contentOffset.y;
      topInset.current =
        typeof event === 'number'
          ? undefined
          : event.nativeEvent.contentInset?.top;
      if (windowRef) {
        hasScrolled.current = true;
        measureHeading();
        return;
      }
      if (!installed.current || anchor === null || !title) return;
      updateShown(!returningToTop() && offset.current + headerHeight > anchor);
    },
    [
      anchor,
      title,
      headerHeight,
      measureHeading,
      windowRef,
      updateShown,
      returningToTop,
    ],
  );
  // Relayout rechecks the same window boundary, without revealing at rest.
  const onTitleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (windowRef) {
        // No pre-layout measurement at rest, and no hidden flash on relayout.
        if (hasScrolled.current) measureHeading();
      } else if (ref?.current) {
        // Preserve the Android content-coordinate path from the baseline.
        ref.current.measure((_x, _y, _width, height, _pageX, pageY) =>
          setAnchorBottom(pageY + offset.current + height),
        );
      } else {
        const { y, height } = event.nativeEvent.layout;
        setAnchorBottom(y + height);
      }
    },
    [ref, setAnchorBottom, measureHeading, windowRef],
  );
  return { onScroll, onTitleLayout, setAnchorBottom };
}
