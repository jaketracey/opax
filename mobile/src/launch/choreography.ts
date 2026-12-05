import { splashCopy } from './copy';
import { splashGeometry as geometry } from './geometry.generated';
import { splash } from './timing';
import {
  emptyReservedRegions,
  placeClear,
  sidesOf,
  type Rect,
  type ReservedRegions,
} from '../design/fold';

/**
 * Where everything on the animated splash starts and settles, as plain
 * numbers from the window size and the text size, so the component's
 * worklets only interpolate and tests can read the same positions.
 *
 * The start uses the native splash's 200 x 144 artwork, the land on its
 * 84pt square and the "OPAX" wordmark at 30pt, centred on the whole window
 * on every device, as the native storyboard centres it, so the handoff from
 * the native splash has no seam. Each letter's pen comes from
 * geometry.generated.ts, where CoreText put it, so four live glyphs drawn at
 * those pens are the wordmark image.
 *
 * The end is the full name, one word a line, left-aligned as a block
 * centred in the safe content area, with the mark settled above it. On
 * adaptive displays that area clears the safe area and local reserved
 * regions, so the unfold carries the lockup from the window's centre to the
 * content's (navigation/DUO.md, "Launch screen"). The letter of OPAX in each
 * word (the X of eXchange is its second glyph) is the travelling glyph; the
 * rest of the word fades in beside it.
 */
export interface Frame {
  width: number;
  height: number;
  fontScale: number;
  /** Supplied for adaptive displays; legacy phone artwork stays unchanged. */
  safeArea?: { top: number; bottom: number; left: number; right: number };
  regions?: ReservedRegions;
}
export interface Point {
  x: number;
  y: number;
}
export interface Square {
  x: number;
  y: number;
  size: number;
}
export interface Letter {
  text: string;
  /** Pen origin on the baseline, in the cover's coordinates. */
  from: Point;
  to: Point;
}
export interface Line {
  text: string;
  baseline: number;
  letter: Letter;
  /** Glyphs before the travelling letter ("e" of eXchange), or null. */
  before: { text: string; x: number } | null;
  /** The rest of the word after the travelling letter. */
  rest: { text: string; x: number };
}
export interface SplashLayout {
  /** Crossfade when a straight unfold would pass through a reserved region. */
  travelClear: boolean;
  /** The name's font size. */
  size: number;
  lineHeight: number;
  /** A glyph's Text box at `size`: its height and the baseline's offset in it. */
  glyph: { height: number; ascent: number };
  /** Top-left of the 200 x 144 lockup canvas (the wordmark image's frame). */
  canvas: Point;
  star: { from: Square; to: Square };
  lines: Line[];
  block: { left: number; top: number; width: number; height: number };
}

export const name = {
  /** The name's size at the default text size: the wordmark's own. */
  base: geometry.wordmark.fontSize,
  /** It grows with Dynamic Type to about 1.5x, then stops, as symbols do. */
  max: 44,
  /** The side margin the longest word keeps on the narrowest screen. */
  margin: 32,
  /** Line height as a multiple of the size. */
  leading: 1.3,
  /** The settled mark's size at the default name size. */
  star: 64,
  /**
   * And on a display with a fold or camera to settle clear of, where the
   * group has less room (the closed Duo's outer screen).
   */
  compactStar: 40,
  /** The gap between the settled star and the name. */
  gap: 24,
  /** How far the rest of a word slides in, in ems. */
  slide: 0.35,
} as const;

const longestWord = Math.max(...geometry.words.map((word) => word.advance));
const glyphHeight = geometry.font.ascent + geometry.font.descent;

/**
 * The name's font size: the wordmark's 30pt, up with Dynamic Type to `max`,
 * and never wider than the longest word can be on this screen. Each word is
 * one line, so nothing wraps or clips at any size.
 */
export function nameFontSize({ width, fontScale }: Frame): number {
  const fit = (width - 2 * name.margin) / longestWord;
  const wanted = Math.min(name.base * Math.max(1, fontScale), name.max);
  return Math.min(wanted, fit);
}

export function splashLayout(frame: Frame): SplashLayout {
  const insets = frame.safeArea ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const regions = frame.regions ?? emptyReservedRegions;
  const safe: Rect = {
    x: insets.left,
    y: insets.top,
    width: Math.max(0, frame.width - insets.left - insets.right),
    height: Math.max(0, frame.height - insets.top - insets.bottom),
  };
  // Fit the full name on the preferred side before placing its fixed group.
  let fitting = safe;
  for (const division of regions.divisions.filter((region) => region.active)) {
    const sides = sidesOf(division, fitting);
    const [first, second] =
      'leading' in sides
        ? [sides.leading, sides.trailing]
        : [sides.top, sides.bottom];
    fitting =
      first.width * first.height > second.width * second.height
        ? first
        : second;
  }
  const size = nameFontSize({ ...frame, width: fitting.width });
  const lineHeight = Math.round(name.leading * size);
  // The first frame is the native storyboard's: the lockup's centre X and Y
  // are pinned to its container view, the whole window, with no safe area or
  // reserved region it could know about. Placing it anywhere else is a jump
  // at handoff (half a side rail on the closed iPhone Duo).
  const canvas = {
    x: (frame.width - geometry.canvas.width) / 2,
    y: (frame.height - geometry.canvas.height) / 2,
  };
  const starFrom = {
    x: canvas.x + geometry.mark.x,
    y: canvas.y + geometry.mark.y,
    size: geometry.mark.size,
  };
  const crowded = [...regions.divisions, ...regions.occlusions].some(
    (region) => region.active,
  );
  const starSize =
    (crowded ? name.compactStar : name.star) * (size / name.base);
  const block = {
    width: longestWord * size,
    height: lineHeight * geometry.words.length,
    left: 0,
    top: 0,
  };
  const total = starSize + name.gap + block.height;
  const settled = placeClear(
    {
      x: fitting.x + (fitting.width - block.width) / 2,
      y: fitting.y + (fitting.height - total) / 2,
      width: block.width,
      height: total,
    },
    regions,
    safe,
  );
  const starTo = {
    x: settled.x + (settled.width - starSize) / 2,
    y: settled.y,
    size: starSize,
  };
  block.left = settled.x;
  block.top = settled.y + starSize + name.gap;
  const ascent = geometry.font.ascent * size;
  const glyph = { height: glyphHeight * size, ascent };
  const lines = geometry.words.map((word, index): Line => {
    const baseline =
      block.top + index * lineHeight + (lineHeight - glyph.height) / 2 + ascent;
    const at = Math.max(0, word.text.indexOf(splashCopy.wordmark[index]!));
    const pen = (glyph: number) => block.left + (word.pens[glyph] ?? 0) * size;
    return {
      text: word.text,
      baseline,
      letter: {
        text: word.text[at]!,
        from: {
          x: canvas.x + geometry.wordmark.pens[index]!,
          y: canvas.y + geometry.wordmark.baseline,
        },
        to: { x: pen(at), y: baseline },
      },
      before: at > 0 ? { text: word.text.slice(0, at), x: pen(0) } : null,
      rest: { text: word.text.slice(at + 1), x: pen(at + 1) },
    };
  });
  const flight = {
    x: Math.min(canvas.x, settled.x),
    y: Math.min(canvas.y, settled.y),
    right: Math.max(
      canvas.x + geometry.canvas.width,
      settled.x + settled.width,
    ),
    bottom: Math.max(
      canvas.y + geometry.canvas.height,
      settled.y + settled.height,
    ),
  };
  const travelClear = ![...regions.divisions, ...regions.occlusions].some(
    (region) =>
      region.active &&
      region.width > 0 &&
      region.height > 0 &&
      flight.x < region.x + region.width &&
      flight.right > region.x &&
      flight.y < region.y + region.height &&
      flight.bottom > region.y,
  );
  return {
    travelClear,
    size,
    lineHeight,
    glyph,
    canvas,
    star: { from: starFrom, to: starTo },
    lines,
    block,
  };
}

/** A line's windows, as fractions of the unfold (timing.ts `splash.windows`). */
export function letterWindow(index: number): [number, number] {
  return shifted(splash.windows.letter, index);
}
export function restWindow(index: number): [number, number] {
  return shifted(splash.windows.rest, index);
}
function shifted(
  span: readonly [number, number],
  index: number,
): [number, number] {
  const delay = index * splash.stagger;
  return [span[0] + delay, Math.min(1, span[1] + delay)];
}

/**
 * Worklets: the pure arithmetic the animated styles run on the UI thread.
 * `progress` is where `t` sits in a window, 0 to 1; `easeOut` is the
 * standard decelerating curve; `lerp` mixes two numbers by it.
 */
export function progress(t: number, span: readonly [number, number]) {
  'worklet';
  const [start, end] = span;
  if (t <= start) return 0;
  if (t >= end) return 1;
  return (t - start) / (end - start);
}
export function easeOut(p: number) {
  'worklet';
  const inverse = 1 - p;
  return 1 - inverse * inverse * inverse;
}
export function lerp(from: number, to: number, p: number) {
  'worklet';
  return from + (to - from) * p;
}

/**
 * The mark beyond the land's image: its seven stars, and the exit's zoom
 * (timing.ts `splash.stars`, `splash.zoom`, `splash.seat`). The land, the
 * stars and the state borders are paths on the mark's square
 * (geometry.generated.ts `art`, map.generated.ts); these worklets say where
 * the square's points land on screen at unfold time `t` and exit time `e`.
 *
 * Until the exit starts the mark is exactly where the land's image is: on
 * its way from the lockup to its settled place above the name. The exit then
 * scales everything about `focus`, a place on the square (the middle of the
 * mainland, or the reader's seat), `zoom.scale` times by the end, while that
 * place drifts to the middle of the screen. Scale grows as a power of `e`,
 * so the flight reads as one steady approach.
 */
export interface MarkFlight {
  /** The centre of the mark's square in the lockup. */
  from: Point;
  /** How far that centre travels, and the scale it settles at. */
  shift: { x: number; y: number; scale: number };
  /** The middle of the screen. */
  centre: Point;
}
export function markFlight(layout: SplashLayout, frame: Frame): MarkFlight {
  const { from, to } = layout.star;
  return {
    from: { x: from.x + from.size / 2, y: from.y + from.size / 2 },
    shift: {
      x: to.x + to.size / 2 - (from.x + from.size / 2),
      y: to.y + to.size / 2 - (from.y + from.size / 2),
      scale: to.size / from.size,
    },
    centre: { x: frame.width / 2, y: frame.height / 2 },
  };
}
const half = geometry.mark.size / 2;

/** Where `focus` is on screen, and the scale the mark is drawn at. */
export function landAt(t: number, e: number, flight: MarkFlight, focus: Point) {
  'worklet';
  const p = easeOut(progress(t, splash.windows.star));
  const settled = lerp(1, flight.shift.scale, p);
  const x = flight.from.x + flight.shift.x * p + (focus.x - half) * settled;
  const y = flight.from.y + flight.shift.y * p + (focus.y - half) * settled;
  const drift = easeOut(progress(e, splash.zoom.drift));
  return {
    x: lerp(x, flight.centre.x, drift),
    y: lerp(y, flight.centre.y, drift),
    /** The mark's scale before the zoom. */
    settled,
    scale: settled * Math.pow(splash.zoom.scale, e),
  };
}

/** A star's arrival window: clockwise from the top, each after the last. */
export function starWindow(index: number): [number, number] {
  'worklet';
  const delay = index * splash.stars.stagger;
  return [
    splash.stars.window[0] + delay,
    Math.min(1, splash.stars.window[1] + delay),
  ];
}

/**
 * One star, by its centre on the square and its place in the clockwise
 * order: where it is, its size, turn and opacity. It arrives during the
 * unfold, then keeps its place beside the land, so the exit carries it out
 * past the edge of the screen. `motion` false (Reduce Motion, or a display
 * the mark cannot cross): it fades up in its settled place and stays there.
 */
export function starAt(
  t: number,
  e: number,
  flight: MarkFlight,
  focus: Point,
  star: Point,
  index: number,
  motion: boolean,
) {
  'worklet';
  if (!motion) {
    const land = landAt(1, 0, flight, focus);
    return {
      x: land.x + (star.x - focus.x) * land.scale,
      y: land.y + (star.y - focus.y) * land.scale,
      scale: land.settled,
      turn: 0,
      opacity: progress(t, [0, 1]),
    };
  }
  const land = landAt(t, e, flight, focus);
  const span = starWindow(index);
  const arrived = easeOut(progress(t, span));
  const shown = progress(t, [span[0], span[0] + 0.45 * (span[1] - span[0])]);
  return {
    x: land.x + (star.x - focus.x) * land.scale,
    y: land.y + (star.y - focus.y) * land.scale,
    scale:
      land.settled *
      lerp(splash.stars.from, 1, arrived) *
      Math.min(
        splash.zoom.starMax,
        Math.pow(splash.zoom.scale, e * splash.zoom.starGrow),
      ),
    turn: splash.stars.turn * (1 - arrived) + splash.zoom.starTurn * e,
    opacity: shown * (1 - progress(e, splash.zoom.starFade)),
  };
}

/**
 * The borders' line width in the square's own units, so it is a steady
 * width on screen however large the land is drawn (`zoom.borders`).
 */
export function borderWidth(scale: number, settled: number) {
  'worklet';
  const { width, widthBy } = splash.zoom.borders;
  const grown = Math.min(
    1,
    Math.log(Math.max(1, scale / settled)) / Math.log(widthBy),
  );
  return lerp(width[0], width[1], grown) / scale;
}

/**
 * The reader's seat at the end of the exit: its opacity and the size of its
 * unit outline in points, given the screen's shorter side (`splash.seat`).
 */
export function seatAt(e: number, shorter: number) {
  'worklet';
  const grown = easeOut(progress(e, splash.seat.grow));
  return {
    opacity: progress(e, splash.seat.in),
    scale: shorter * splash.seat.size * lerp(splash.seat.from, 1, grown),
  };
}

/**
 * Motion blur's clock. The cover eases the exit in and out (a quadratic,
 * LaunchHandoff's `exitEasing`); `exitTime` turns its progress back into
 * plain time and `exitEase` forward again. `shutterAt` is the exit as it was
 * `back` of the way across a shutter that is `shutter` of the exit long:
 * 0 is now, 1 the shutter's opening. At the ends of the exit, where it moves
 * slowly, every moment is nearly the same and nothing smears.
 */
export function exitEase(time: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, time));
  return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
}
export function exitTime(e: number) {
  'worklet';
  const x = Math.min(1, Math.max(0, e));
  return x < 0.5 ? Math.sqrt(x / 2) : 1 - Math.sqrt((1 - x) / 2);
}
export function shutterAt(e: number, back: number, shutter: number) {
  'worklet';
  if (back <= 0 || shutter <= 0 || e <= 0) return e;
  return exitEase(exitTime(e) - shutter * back);
}
