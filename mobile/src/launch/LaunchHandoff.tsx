import {
  Group,
  Path,
  Points,
  Rect,
  Skia,
  Vertices,
  type SkPath,
} from '@shopify/react-native-skia';
import { StatusBar } from 'expo-status-bar';
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
  type ColorSchemeName,
  type TextStyle,
} from 'react-native';
import { PlainPressable as Pressable } from '../design/pressable';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useAdaptiveDevice } from '../design/adaptive';
import { SizedCanvas } from '../design/canvas';
import { ReservedRegionArea, useReservedRegions } from '../design/fold-area';
import { useReduceMotionSetting } from '../design/accessibility';
import { paletteFor } from '../design/palette';
import { fonts } from '../design/tokens.generated';
import {
  borderWidth,
  easeOut,
  landAt,
  lerp,
  letterWindow,
  markFlight,
  name,
  progress,
  restWindow,
  seatAt,
  shutterAt,
  splashLayout,
  starAt,
  type Line,
  type MarkFlight,
  type Point,
  type SplashLayout,
} from './choreography';
import { splashCopy } from './copy';
import { splashGeometry } from './geometry.generated';
import { launchMap } from './map.generated';
import { markFullSplashPlayed } from './played';
import type { LaunchSeat } from './seat';
import {
  hideNativeSplash,
  launchSeat,
  launchSequence,
  splashPhase,
  splashReleased,
  subscribeSplash,
  type LaunchSequence,
} from './splash';
import { fadeStart, handoff, lockup, splash } from './timing';

// Brand artwork: the launch field is navy in both appearances, like the icon
// and the native launch screen it continues, so these are the light hexes
// and never `colors`, which resolve dark.
const brand = paletteFor('light');
const field = {
  ground: brand.navy,
  text: brand.paper,
  land: brand.bronzeBright,
  stars: brand.onNavySoft,
} as const;

/** How far into the exit the land's image gives way to its path (MarkLayer). */
const landHandover = 0.004;

/** How long the cover waits for the sequence decision before taking the short one. */
const pendingCap = 300;

/**
 * The launch cover: the native splash's layers (the land and the "OPAX"
 * wordmark on navy), drawn where the native storyboard draws them, centred
 * on the window. Adaptive displays settle the name clear of their safe area
 * and reserved regions, so the unfold carries it there (navigation/DUO.md).
 * Then one of two sequences runs (timing.ts):
 *
 * - `short`: hold until `ready` (never past `handoff.latestFade` when
 *   `latest`), then crossfade out.
 * - `full`: the four letters of OPAX travel into the full name, one word a
 *   line, the rest of each word fading in beside its letter, while the land
 *   settles above and its seven stars arrive around it; a hold; then the
 *   view flies into the land past its state borders as the stars scatter and
 *   the field fades to the app beneath (MarkLayer). With `seat`, the reader's
 *   saved seat, it flies to the seat and shows its outline first. A tap
 *   skips to the exit once the app is ready. Reduce Motion, or a display
 *   with a fold or camera in the way: the name crossfades in place of the
 *   unfold, and the exit is a plain fade.
 *
 * The app is mounted and loading underneath from the first frame. The cover
 * takes touches only to be skipped and is hidden from VoiceOver, which hears
 * the name once as it unfolds and then lands in the app. `instant`: the cover
 * is already hidden under the welcome's full-screen modal, so it goes
 * without a fade. `pending`: the sequence is not decided yet; the first frame
 * is the same either way, so the cover draws and only motion waits.
 */
export function LaunchHandoff(props: LaunchHandoffProps) {
  return (
    <ReservedRegionArea
      style={[StyleSheet.absoluteFill, { pointerEvents: 'box-none' }]}
    >
      <LaunchCover {...props} />
    </ReservedRegionArea>
  );
}

type LaunchHandoffProps = {
  ready: boolean;
  latest?: boolean;
  instant?: boolean;
  sequence?: LaunchSequence;
  /** The reader's saved seat, where the full sequence's exit ends. */
  seat?: LaunchSeat | null;
  onDone: () => void;
  testID?: string;
};

/**
 * The status bar icons over the cover: light on its navy, then the page's own
 * (dark on the light paper) once the fade has passed halfway, so they are never
 * white on the light page while the cover is still going. Android only: iOS
 * keeps its icons light until the cover unmounts. On a dark page the page's
 * own icons are light too, so nothing changes at the halfway point.
 */
export function coverBarStyle(
  os: string,
  pageShows: boolean,
  scheme?: ColorSchemeName | null,
) {
  return os === 'android' && pageShows && scheme !== 'dark' ? 'dark' : 'light';
}

function LaunchCover({
  ready,
  latest = false,
  instant = false,
  sequence = 'short',
  seat = null,
  onDone,
  testID = 'launch-handoff',
}: LaunchHandoffProps) {
  const frame = useWindowDimensions();
  const scheme = useColorScheme();
  const adaptive = useAdaptiveDevice();
  const insets = useContext(SafeAreaInsetsContext);
  const regions = useReservedRegions();
  const layout = useMemo(
    () =>
      splashLayout({
        width: frame.width,
        height: frame.height,
        fontScale: frame.fontScale,
        safeArea: adaptive ? (insets ?? undefined) : undefined,
        regions,
      }),
    [frame.width, frame.height, frame.fontScale, adaptive, insets, regions],
  );
  const reduced = useReduceMotionSetting();
  const [loaded, setLoaded] = useState(0);
  const drawn = loaded >= 2;
  // The layers are on screen and Reduce Motion is known: the cover is what
  // the reader sees from here, so the native splash can go.
  const shown = drawn && reduced !== null;
  const hidden = useRef(false);
  const shownAt = useRef(0);
  const [fallback, setFallback] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const [skipped, setSkipped] = useState(false);
  // The exit, once it starts, and the seat it shows (fixed at that moment).
  const [leavingWith, setLeavingWith] = useState<{
    seat: LaunchSeat | null;
  } | null>(null);
  const exiting = leavingWith !== null;
  const reveal = leavingWith?.seat ?? null;
  // Halfway through the fade the page, not the navy field, is most of what
  // is on screen: Android's icons follow it from there (see StatusBar below).
  const [pageShows, setPageShows] = useState(false);
  const started = useRef<'full' | 'short' | null>(null);
  const leaving = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const t = useSharedValue(0);
  const exit = useSharedValue(0);
  // Motion blur's shutter, as a fraction of the exit's length (set by `leave`).
  const shutter = useSharedValue(0);
  // Motion: the mark can travel. Zoom: and nothing on the display is in the
  // way of an exit that fills it.
  const motion = reduced === false && layout.travelClear;
  const zoom =
    motion &&
    ![...regions.divisions, ...regions.occlusions].some(
      (region) => region.active,
    );
  const later = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(fn, ms);
    timers.current.push(timer);
    return timer;
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(
    () => () => {
      cancelAnimation(t);
      cancelAnimation(exit);
    },
    [t, exit],
  );

  // Hide the native splash once the layers draw, in the storyboard's place
  // on every device. Declared before the effects below so `shownAt` is set
  // when they first run.
  useEffect(() => {
    if (!shown || hidden.current) return;
    hidden.current = true;
    hideNativeSplash();
    shownAt.current = Date.now();
  }, [shown]);

  // A decision that never comes must not hold the cover: take the short one.
  useEffect(() => {
    if (!shown || sequence !== 'pending' || fallback) return;
    const timer = later(() => setFallback(true), pendingCap);
    return () => clearTimeout(timer);
  }, [shown, sequence, fallback, later]);
  const effective: 'full' | 'short' | null =
    sequence === 'pending' ? (fallback ? 'short' : null) : sequence;

  // The full sequence, once: settle, unfold (or crossfade), hold.
  useEffect(() => {
    if (!shown || reduced === null || effective !== 'full' || instant) return;
    if (started.current) return;
    started.current = 'full';
    const beats = reduced ? splash.reduced : splash.full;
    const unfold = reduced ? splash.reduced.crossfade : splash.full.unfold;
    later(() => {
      // A tap during the settle has already started the exit.
      if (leaving.current) return;
      t.set(
        withTiming(1, {
          duration: unfold,
          easing: reduced ? Easing.inOut(Easing.quad) : Easing.linear,
        }),
      );
      AccessibilityInfo.announceForAccessibility(splashCopy.announcement);
      later(() => setUnfolded(true), unfold + beats.hold);
    }, beats.settle);
  }, [shown, reduced, effective, instant, later, t]);

  // The exit, once: the field fades over `duration`, then the parent unmounts.
  const leave = useCallback(
    (duration: number, show: LaunchSeat | null = null) => {
      if (leaving.current) return;
      leaving.current = true;
      setLeavingWith({ seat: show });
      shutter.set(splash.zoom.shutter / Math.max(1, duration));
      exit.set(withTiming(1, { duration, easing: exitEasing }));
      // Android's icons turn dark halfway through (coverBarStyle). iOS keeps
      // its icons light until the cover unmounts, so it sets nothing here:
      // the state change redrew the cover once in the middle of the fade.
      if (Platform.OS === 'android')
        later(() => setPageShows(true), duration / 2);
      if (started.current === 'full') void markFullSplashPlayed();
      later(onDone, duration);
    },
    [exit, shutter, later, onDone],
  );

  // When the cover may go.
  useEffect(() => {
    if (!shown || reduced === null || exiting || effective === null) return;
    if (instant) {
      if (ready) leave(handoff.reducedFade);
      return;
    }
    if (effective === 'full') {
      if (!(unfolded || skipped) || !(ready || latest)) return;
      const quick = skipped && !unfolded;
      // A tap's quick exit flies toward the seat but has no time to show it.
      const show = zoom && !quick ? seat : null;
      leave(
        quick
          ? splash.skipExit
          : reduced
            ? splash.reduced.exit
            : show
              ? splash.seatExit
              : splash.full.exit,
        show,
      );
      return;
    }
    started.current ??= 'short';
    const fade = reduced ? handoff.reducedFade : handoff.fade;
    const elapsed = Date.now() - shownAt.current;
    if (ready) {
      const timer = later(
        () => leave(fade),
        Math.max(0, fadeStart(elapsed, reduced) - elapsed),
      );
      return () => clearTimeout(timer);
    }
    if (!latest) return;
    const timer = later(
      () => leave(fade),
      Math.max(0, handoff.latestFade - elapsed),
    );
    return () => clearTimeout(timer);
  }, [
    shown,
    reduced,
    exiting,
    effective,
    instant,
    ready,
    latest,
    unfolded,
    skipped,
    zoom,
    seat,
    later,
    leave,
  ]);

  const skip = useCallback(() => {
    if (started.current === 'full') setSkipped(true);
  }, []);
  const onLoad = useCallback(() => setLoaded((n) => n + 1), []);

  const zoomFade = reveal ? splash.seat.fade : splash.zoom.fade;
  const fieldStyle = useAnimatedStyle(() => ({
    opacity: zoom ? 1 - progress(exit.get(), zoomFade) : 1 - exit.get(),
  }));
  const nameWindow = splash.zoom.name;
  const nameScale = splash.zoom.nameScale;
  const nameStyle = useAnimatedStyle(() => {
    if (!zoom) return { opacity: 1, transform: [] };
    const p = progress(exit.get(), nameWindow);
    return { opacity: 1 - p, transform: [{ scale: lerp(1, nameScale, p) }] };
  });
  const { star, canvas } = layout;
  const flight = useMemo(
    () => markFlight(layout, { ...frame, fontScale: frame.fontScale }),
    [layout, frame],
  );
  const starShift = flight.shift;
  // Where the exit flies to: the saved seat, or the middle of the mainland.
  const focus = seat?.target ?? art.focus;
  const starWindow = splash.windows.star;
  const starStyle = useAnimatedStyle(() => {
    if (!motion) return { opacity: 1 - progress(t.get(), [0, 1]) };
    const p = easeOut(progress(t.get(), starWindow));
    return {
      // The exit redraws the land as a path (MarkLayer), in this image's
      // place. The image stays for the exit's first two frames, while the
      // path is within a few percent of it, so no frame has neither.
      opacity: zoom && exit.get() > landHandover ? 0 : 1,
      transform: [
        { translateX: lerp(0, starShift.x, p) },
        { translateY: lerp(0, starShift.y, p) },
        { scale: lerp(1, starShift.scale, p) },
      ],
    };
  });
  const starSettledStyle = useAnimatedStyle(() => ({
    opacity: progress(t.get(), [0, 1]),
  }));
  const swapWindow = splash.windows.swap;
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress(t.get(), motion ? swapWindow : [0, 1]),
  }));

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.field,
        { pointerEvents: exiting ? 'none' : 'auto' },
        fieldStyle,
      ]}
    >
      <StatusBar style={coverBarStyle(Platform.OS, pageShows, scheme)} />
      <Pressable
        feedback="none"
        accessible={false}
        onPress={skip}
        style={StyleSheet.absoluteFill}
        testID={`${testID}-skip`}
      >
        <View style={StyleSheet.absoluteFill}>
          {effective === 'full' && reduced !== null ? (
            <MarkLayer
              t={t}
              exit={exit}
              shutter={shutter}
              flight={flight}
              focus={focus}
              motion={motion}
              zoom={zoom}
              seat={zoom ? seat : null}
              reveal={reveal !== null}
              width={frame.width}
              height={frame.height}
              testID={`${testID}-sky`}
            />
          ) : null}
          <Animated.Image
            source={require('../../assets/splash/land.png')}
            fadeDuration={0}
            onLoad={onLoad}
            onError={onLoad}
            testID={`${testID}-mark`}
            style={[
              styles.layer,
              {
                left: star.from.x,
                top: star.from.y,
                width: star.from.size,
                height: star.from.size,
              },
              starStyle,
            ]}
          />
          {motion ? null : (
            <Animated.Image
              source={require('../../assets/splash/land.png')}
              fadeDuration={0}
              testID={`${testID}-mark-settled`}
              style={[
                styles.layer,
                {
                  left: star.to.x,
                  top: star.to.y,
                  width: star.to.size,
                  height: star.to.size,
                },
                starSettledStyle,
              ]}
            />
          )}
          <Animated.Image
            source={require('../../assets/splash/wordmark.png')}
            fadeDuration={0}
            onLoad={onLoad}
            onError={onLoad}
            testID={`${testID}-wordmark`}
            style={[
              styles.layer,
              {
                left: canvas.x,
                top: canvas.y,
                width: lockup.width,
                height: lockup.height,
              },
              wordmarkStyle,
            ]}
          />
          <Animated.View
            style={[StyleSheet.absoluteFill, nameStyle]}
            testID={`${testID}-name`}
          >
            {layout.lines.map((line, index) => (
              <NameLine
                key={line.text}
                line={line}
                index={index}
                layout={layout}
                motion={motion}
                t={t}
                testID={`${testID}-line-${index}`}
              />
            ))}
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * One word of the name: the travelling letter of OPAX, any glyphs before it
 * and the rest of the word, each a Text placed by its pen on the baseline.
 * Every Text is the final size; the letter starts scaled to the wordmark's
 * 30pt about its pen, so at the default text size it only translates.
 */
function NameLine({
  line,
  index,
  layout,
  motion,
  t,
  testID,
}: {
  line: Line;
  index: number;
  layout: SplashLayout;
  motion: boolean;
  t: { get(): number };
  testID: string;
}) {
  const { size, glyph } = layout;
  const windows = {
    letter: letterWindow(index),
    rest: restWindow(index),
    swap: splash.windows.swap,
  };
  const { letter } = line;
  const travel = {
    x: letter.from.x - letter.to.x,
    y: letter.from.y - letter.to.y,
    scale: name.base / size,
  };
  const slide = name.slide * size;
  const letterStyle = useAnimatedStyle(() => {
    const shown = progress(t.get(), motion ? windows.swap : [0, 1]);
    if (!motion) return { opacity: shown, transform: [] };
    const p = easeOut(progress(t.get(), windows.letter));
    return {
      opacity: shown,
      transform: [
        { translateX: lerp(travel.x, 0, p) },
        { translateY: lerp(travel.y, 0, p) },
        { scale: lerp(travel.scale, 1, p) },
      ],
    };
  });
  const restStyle = useAnimatedStyle(() => {
    if (!motion) return { opacity: progress(t.get(), [0, 1]), transform: [] };
    const p = easeOut(progress(t.get(), windows.rest));
    return { opacity: p, transform: [{ translateX: lerp(-slide, 0, p) }] };
  });
  const beforeStyle = useAnimatedStyle(() => {
    if (!motion) return { opacity: progress(t.get(), [0, 1]), transform: [] };
    const p = easeOut(progress(t.get(), windows.rest));
    return {
      opacity: p,
      transform: [{ translateX: lerp(slide * 0.6, 0, p) }],
    };
  });
  const text: TextStyle = {
    fontFamily: fonts.sansBold,
    // a11y-ok(raw-font-size): the launch wordmark matches the native splash
    // frame for frame; the overlay is hidden from the reader and never scales.
    fontSize: size,
    lineHeight: glyph.height,
    color: field.text,
    includeFontPadding: false,
  };
  const top = line.baseline - glyph.ascent;
  return (
    <View style={StyleSheet.absoluteFill} testID={testID}>
      <Animated.Text
        allowFontScaling={false}
        numberOfLines={1}
        testID={`${testID}-letter`}
        style={[
          styles.glyph,
          text,
          { left: letter.to.x, top, transformOrigin: [0, glyph.ascent, 0] },
          letterStyle,
        ]}
      >
        {letter.text}
      </Animated.Text>
      {line.before ? (
        <Animated.Text
          allowFontScaling={false}
          numberOfLines={1}
          testID={`${testID}-before`}
          style={[
            styles.glyph,
            text,
            { left: line.before.x, top },
            beforeStyle,
          ]}
        >
          {line.before.text}
        </Animated.Text>
      ) : null}
      <Animated.Text
        allowFontScaling={false}
        numberOfLines={1}
        testID={`${testID}-rest`}
        style={[styles.glyph, text, { left: line.rest.x, top }, restStyle]}
      >
        {line.rest.text}
      </Animated.Text>
    </View>
  );
}

const art = splashGeometry.art;
type Clock = { get(): number };
/** The exit's curve. Motion blur reads time back out of it (`exitTime`). */
const exitEasing = Easing.inOut(Easing.quad);
const samples = splash.zoom.samples;
const landSamples = Array.from({ length: samples }, (_, index) => index);
// Trailing copies, oldest first, then the thing itself at full strength.
const copies = (trail: readonly number[]) => [
  ...trail
    .map((strength, index) => ({
      back: (index + 1) / trail.length,
      strength,
    }))
    .reverse(),
  { back: 0, strength: 1 },
];
const borderCopies = copies(splash.zoom.trail).map((copy) => ({
  ...copy,
  back: copy.back * splash.zoom.borderShutter,
}));
const starCopies = copies(splash.zoom.starTrail);
/** x then y for each point, as the points Skia draws. */
const pointsOf = (flat: readonly number[]): Point[] => {
  const points: Point[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2)
    points.push({ x: flat[i]!, y: flat[i + 1]! });
  return points;
};
// The land as triangles and the borders as line strips (map.generated.ts).
// Skia draws both on the GPU at any size. A large anti-aliased path, or
// anything clipped to one, it rasterises on the CPU every frame: a dozen
// copies of that a frame stalled build 94's exit for a third of a second.
const landPoints = pointsOf(launchMap.land.points);
const landTriangles = [...launchMap.land.triangles];
const borderStrips = launchMap.borders.map(pointsOf);

type MarkClocks = {
  t: Clock;
  exit: Clock;
  shutter: Clock;
  flight: MarkFlight;
  focus: Point;
};

/**
 * Everything on the mark that is not the land's image, drawn with Skia so it
 * stays sharp at any size and takes no touches:
 *
 * - The seven stars. They arrive around the land during the unfold,
 *   clockwise from the top (choreography.ts `starAt`), and the exit carries
 *   them out past the edges, each trailing fainter copies of itself.
 * - The exit's zoom, when `zoom`. The land takes its image's place and grows
 *   about `focus` until the gold fills the screen (`landAt`), drawn at
 *   several moments across a shutter so its coast smears as it moves; the
 *   state borders show on it.
 * - With `seat` and `reveal`, the reader's saved seat: the gold washes over
 *   the screen and the seat's outline grows out of the place the view flew
 *   to.
 *
 * Until the exit starts the zoom's layers are drawn at `zoom.warm`, hidden
 * under the land's image (and the seat's navy on the navy field), so the
 * exit's first frame has nothing new to set up.
 */
const MarkLayer = memo(function MarkLayer({
  motion,
  zoom,
  seat,
  reveal,
  width,
  height,
  testID,
  ...clocks
}: MarkClocks & {
  motion: boolean;
  zoom: boolean;
  seat: LaunchSeat | null;
  reveal: boolean;
  width: number;
  height: number;
  testID: string;
}) {
  const { t, exit, flight, focus } = clocks;
  const outline = useMemo(
    () => (seat ? Skia.Path.MakeFromSVGString(seat.d) : null),
    [seat],
  );
  const present = useDerivedValue(() =>
    exit.get() > 0 ? 1 : splash.zoom.warm,
  );
  const wash = useDerivedValue(() =>
    reveal ? progress(exit.get(), splash.seat.wash) : 0,
  );
  const shorter = Math.min(width, height);
  const seatOpacity = useDerivedValue(() => {
    if (exit.get() <= 0) return splash.zoom.warm;
    return reveal ? seatAt(exit.get(), shorter).opacity : 0;
  });
  const seatTransform = useDerivedValue(() => {
    // Before the exit: still, where the mark settles and at its full size,
    // so the faint copy that warms it up is drawn once and kept.
    const waiting = exit.get() <= 0;
    const at = waiting
      ? landAt(1, 0, flight, focus)
      : landAt(t.get(), exit.get(), flight, focus);
    return [
      { translateX: at.x },
      { translateY: at.y },
      { scale: seatAt(waiting ? 1 : exit.get(), shorter).scale },
    ];
  });
  return (
    <SizedCanvas
      width={width}
      height={height}
      testID={testID}
      style={[styles.layer, { left: 0, top: 0, pointerEvents: 'none' }]}
    >
      {zoom ? (
        <Group opacity={present}>
          {landSamples.map((index) => (
            <LandSample key={index} index={index} {...clocks} />
          ))}
          {borderCopies.map((copy) => (
            <BorderCopy key={copy.back} {...copy} {...clocks} />
          ))}
        </Group>
      ) : null}
      {zoom && outline ? (
        <>
          <Rect
            x={0}
            y={0}
            width={width}
            height={height}
            color={field.land}
            opacity={wash}
          />
          <Group transform={seatTransform} opacity={seatOpacity}>
            <Path path={outline} color={field.ground} />
          </Group>
        </>
      ) : null}
      {art.stars.map((star, index) => (
        <MarkStar
          key={index}
          star={star}
          index={index}
          motion={motion}
          {...clocks}
        />
      ))}
    </SizedCanvas>
  );
});

/**
 * The land at one moment of the shutter: `index` 0 is now, the last is the
 * shutter's opening. The land only grows, so each older copy lies inside the
 * newer ones. Drawn newest first and faintest, each older one over it and
 * stronger, the gold is solid where every moment had land and thins evenly
 * toward the edge the coast has just reached. That thinning is also what
 * smooths the triangles' edges, which are not anti-aliased themselves.
 */
function LandSample({
  index,
  t,
  exit,
  shutter,
  flight,
  focus,
}: MarkClocks & { index: number }) {
  const back = index / (samples - 1);
  const transform = useDerivedValue(() => {
    const at = landAt(
      t.get(),
      shutterAt(exit.get(), back, shutter.get()),
      flight,
      focus,
    );
    return [
      { translateX: at.x },
      { translateY: at.y },
      { scale: at.scale },
      { translateX: -focus.x },
      { translateY: -focus.y },
    ];
  });
  return (
    <Group transform={transform}>
      <Vertices
        vertices={landPoints}
        indices={landTriangles}
        mode="triangles"
        color={field.land}
        opacity={1 / (samples - index)}
      />
    </Group>
  );
}

/**
 * The state borders at one moment of the shutter: line strips already cut to
 * the coast, so nothing clips them here. Each stretch of a strip is drawn as
 * its own straight line, which Skia fills on the GPU; square ends close the
 * corners between them.
 */
function BorderCopy({
  back,
  strength,
  t,
  exit,
  shutter,
  flight,
  focus,
}: MarkClocks & { back: number; strength: number }) {
  const transform = useDerivedValue(() => {
    const at = landAt(
      t.get(),
      shutterAt(exit.get(), back, shutter.get()),
      flight,
      focus,
    );
    return [
      { translateX: at.x },
      { translateY: at.y },
      { scale: at.scale },
      { translateX: -focus.x },
      { translateY: -focus.y },
    ];
  });
  const width = useDerivedValue(() => {
    const at = landAt(
      t.get(),
      shutterAt(exit.get(), back, shutter.get()),
      flight,
      focus,
    );
    return borderWidth(at.scale, at.settled);
  });
  // Never quite nothing, so the lines are set up before they are needed; at
  // `warm` on the gold they cannot be seen.
  const opacity = useDerivedValue(
    () =>
      strength *
      Math.max(splash.zoom.warm, progress(exit.get(), splash.zoom.borders.in)),
  );
  return (
    <Group transform={transform} opacity={opacity}>
      {borderStrips.map((strip, index) => (
        <Points
          key={index}
          points={strip}
          mode="polygon"
          style="stroke"
          strokeWidth={width}
          strokeCap="square"
          color={field.ground}
        />
      ))}
    </Group>
  );
}

/** One star and its trail. */
function MarkStar({
  star,
  index,
  motion,
  ...clocks
}: MarkClocks & {
  star: { d: string; x: number; y: number };
  index: number;
  motion: boolean;
}) {
  const path = useMemo(() => Skia.Path.MakeFromSVGString(star.d), [star.d]);
  if (!path) return null;
  return (
    <>
      {starCopies.map((copy) => (
        <StarCopy
          key={copy.back}
          path={path}
          star={star}
          index={index}
          motion={motion}
          {...copy}
          {...clocks}
        />
      ))}
    </>
  );
}

function StarCopy({
  path,
  star,
  index,
  motion,
  back,
  strength,
  t,
  exit,
  shutter,
  flight,
  focus,
}: MarkClocks & {
  path: SkPath;
  /** The star's centre on the square: the generated object, so it is stable. */
  star: { x: number; y: number };
  index: number;
  motion: boolean;
  back: number;
  strength: number;
}) {
  const opacity = useDerivedValue(() => {
    // A trailing copy shows only while the exit is moving the star.
    if (back > 0 && exit.get() <= 0) return 0;
    const e = shutterAt(exit.get(), back, shutter.get());
    return (
      strength * starAt(t.get(), e, flight, focus, star, index, motion).opacity
    );
  });
  const transform = useDerivedValue(() => {
    const e = shutterAt(exit.get(), back, shutter.get());
    const at = starAt(t.get(), e, flight, focus, star, index, motion);
    return [
      { translateX: at.x },
      { translateY: at.y },
      { rotate: at.turn },
      { scale: at.scale },
      { translateX: -star.x },
      { translateY: -star.y },
    ];
  });
  return (
    <Group transform={transform} opacity={opacity}>
      <Path path={path} color={field.stars} />
    </Group>
  );
}

/** The root's cover, driven by the launch decision in splash.ts. */
export function RootLaunchHandoff({ onDone }: { onDone: () => void }) {
  const released = useSyncExternalStore(
    subscribeSplash,
    splashReleased,
    splashReleased,
  );
  const phase = useSyncExternalStore(subscribeSplash, splashPhase, splashPhase);
  const decided = useSyncExternalStore(
    subscribeSplash,
    launchSequence,
    launchSequence,
  );
  const seat = useSyncExternalStore(subscribeSplash, launchSeat, launchSeat);
  return (
    <LaunchHandoff
      ready={released}
      latest={phase === 'plain'}
      // Only a plain launch unfolds the name here; on a first launch the
      // welcome draws its own cover over this one and unfolds it there.
      sequence={phase === 'plain' ? decided : 'short'}
      seat={phase === 'plain' ? seat : null}
      // Under the welcome the cover is already out of sight: the welcome
      // draws its own copy of the splash and dissolves that instead.
      instant={phase === 'welcome' && released}
      onDone={onDone}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    ...StyleSheet.absoluteFill,
    backgroundColor: field.ground,
  },
  layer: { position: 'absolute' },
  glyph: { position: 'absolute' },
});
