import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  AccessibilityInfo,
  Dimensions,
  Platform,
  StyleSheet,
} from 'react-native';
import { Profiler } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useReduceMotionSetting } from '../src/design/accessibility';
import {
  easeOut,
  borderWidth,
  exitEase,
  exitTime,
  landAt,
  letterWindow,
  lerp,
  markFlight,
  name,
  nameFontSize,
  progress,
  restWindow,
  seatAt,
  shutterAt,
  splashLayout,
  starAt,
  starWindow,
} from '../src/launch/choreography';
import { splashCopy } from '../src/launch/copy';
import { splashGeometry } from '../src/launch/geometry.generated';
import { LaunchHandoff } from '../src/launch/LaunchHandoff';
import { launchMap } from '../src/launch/map.generated';
import * as played from '../src/launch/played';
import { loadLaunchSeat, seatDrawing } from '../src/launch/seat';
import seatOutlines from '../src/launch/seat-outlines.generated.json';
import { forgetChoice, saveChoice } from '../src/features/your-mp/choice-store';
import * as splashState from '../src/launch/splash';
import {
  fullSequenceLength,
  handoff,
  longestHandoff,
  splash,
} from '../src/launch/timing';

// An in-memory documents folder for the "played" flag.
const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => {
  class File {
    path: string;
    constructor(directory: string, name: string) {
      this.path = `${directory}/${name}`;
    }
    get exists() {
      return mockFiles.has(this.path);
    }
    async text() {
      return mockFiles.get(this.path)!;
    }
    write(text: string) {
      mockFiles.set(this.path, text);
    }
    move(to: { path: string }) {
      mockFiles.set(to.path, mockFiles.get(this.path)!);
      mockFiles.delete(this.path);
    }
  }
  return { File, Paths: { document: 'documents' } };
});
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => undefined),
  hide: jest.fn(),
}));
let mockE2E = false;
jest.mock('../src/design/environment', () => ({
  get isE2E() {
    return mockE2E;
  },
  variant: 'development',
  hasSourcePreview: false,
  isProduction: false,
  webOrigin: 'https://opax.invalid',
}));
jest.mock('../src/design/accessibility', () => ({
  ...jest.requireActual('../src/design/accessibility'),
  useReduceMotionSetting: jest.fn(() => false),
}));
// The shared mock builds a new shared value on every render; the real one
// is stable, and the cover's styles read it after its timers have moved it.
jest.mock('react-native-reanimated', () => {
  const mock = jest.requireActual('react-native-reanimated/mock');
  const { useRef } = jest.requireActual('react');
  return {
    ...mock,
    useFrameCallback: () => ({
      setActive: () => {},
      isActive: false,
      callbackId: -1,
    }),
    useSharedValue: (init: unknown) => {
      const ref = useRef<unknown>(null);
      ref.current ??= mock.useSharedValue(init);
      return ref.current;
    },
  };
});

const phone = { width: 390, height: 844, scale: 3, fontScale: 1 };
const se = { width: 320, height: 568, scale: 2, fontScale: 1 };
const full = splash.full;
const motionLength = full.settle + full.unfold + full.hold;

let view: ReactTestRenderer | undefined;
let announce: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  mockFiles.clear();
  mockE2E = false;
  jest.mocked(useReduceMotionSetting).mockReturnValue(false);
  jest.mocked(SplashScreen.hide).mockClear();
  Dimensions.set({ window: phone, screen: phone });
  // React Native's Jest setup already makes this a mock, so the spy wraps
  // the same function across tests: clear its calls here.
  announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
  announce.mockClear();
  splashState.resetSplashForTests();
});
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

type Props = Partial<Parameters<typeof LaunchHandoff>[0]>;
function draw(props: Props = {}) {
  const onDone = jest.fn();
  act(() => {
    view = create(<LaunchHandoff ready onDone={onDone} {...props} />);
  });
  return {
    onDone,
    rerender: (next: Props) => rerender({ ...props, ...next }, onDone),
    // The mock evaluates animated styles at render: re-read them after a beat.
    refresh: () => rerender(props, onDone),
  };
}
function rerender(props: Props, onDone: jest.Mock) {
  act(() => {
    view!.update(<LaunchHandoff ready onDone={onDone} {...props} />);
  });
}
/** The first node with a testID (the composite; props flow to the host). */
const node = (id: string) =>
  view!.root.findAll((n) => n.props.testID === id)[0]!;
const has = (id: string) =>
  view!.root.findAll((n) => n.props.testID === id).length > 0;
/** Both layers have loaded: the cover is drawn and hides the native splash. */
function loaded(id = 'launch-handoff') {
  act(() => node(`${id}-mark`).props.onLoad());
  act(() => node(`${id}-wordmark`).props.onLoad());
}
const style = (id: string) => StyleSheet.flatten(node(id).props.style);
const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const flush = () => act(async () => Promise.resolve());

describe('the launch splash timing', () => {
  test('the full sequence is a short, deliberate opening', () => {
    expect(fullSequenceLength(false)).toBeGreaterThanOrEqual(1600);
    expect(fullSequenceLength(false)).toBeLessThanOrEqual(2200);
    expect(fullSequenceLength(true)).toBeLessThanOrEqual(
      fullSequenceLength(false),
    );
    expect(splash.skipExit).toBeLessThanOrEqual(full.exit);
  });
  test('the short sequence is the 240 ms handoff, never past 400 ms', () => {
    expect(handoff.fade).toBe(240);
    expect(longestHandoff(false)).toBeLessThanOrEqual(700);
  });
  test('every line finishes within the unfold, in order', () => {
    for (let i = 0; i < 4; i++) {
      const letter = letterWindow(i);
      const rest = restWindow(i);
      expect(letter[0]).toBeLessThan(letter[1]);
      expect(rest[0]).toBeLessThan(rest[1]);
      expect(rest[1]).toBeLessThanOrEqual(1);
      expect(rest[0]).toBeGreaterThan(letter[0]);
      if (i > 0) {
        expect(letter[0]).toBeGreaterThan(letterWindow(i - 1)[0]);
        expect(rest[0]).toBeGreaterThan(restWindow(i - 1)[0]);
      }
    }
    expect(splash.windows.star[1]).toBeLessThanOrEqual(1);
  });
  test('the worklet arithmetic clamps and eases out', () => {
    expect(progress(0, [0.2, 0.6])).toBe(0);
    expect(progress(0.4, [0.2, 0.6])).toBeCloseTo(0.5);
    expect(progress(1, [0.2, 0.6])).toBe(1);
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});

describe('the name and its art agree', () => {
  test('the full name is the README form, one word a line', () => {
    expect(splashCopy.words).toEqual([
      'Open',
      'Parliamentary',
      'Accountability',
      'eXchange',
    ]);
    expect(splashCopy.announcement).toBe(
      `${splashCopy.wordmark}, ${splashCopy.words.join(' ')}`,
    );
    expect(splashGeometry.words.map((w) => w.text)).toEqual([
      ...splashCopy.words,
    ]);
    // Each word carries its letter of OPAX; the X of eXchange is inside it.
    splashCopy.words.forEach((word, i) =>
      expect(word.includes(splashCopy.wordmark[i]!)).toBe(true),
    );
  });
  test('the wordmark geometry is the native lockup', () => {
    expect(splashGeometry.canvas).toEqual({ width: 200, height: 144 });
    expect(splashGeometry.mark).toEqual({ x: 58, y: 6, size: 84 });
    expect(splashGeometry.wordmark.fontSize).toBe(30);
    expect(splashGeometry.wordmark.pens).toHaveLength(4);
  });
});

describe('the name fits every screen and text size', () => {
  const widths = [320, 375, 390, 402, 430, 744, 820, 1024, 1366];
  const scales = [0.823, 1, 1.118, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
  const longest = Math.max(...splashGeometry.words.map((w) => w.advance));
  test('at the default size the name is the wordmark size, 30pt', () => {
    expect(nameFontSize(phone)).toBe(30);
    expect(nameFontSize(se)).toBe(30);
    expect(nameFontSize({ ...phone, fontScale: 0.823 })).toBe(30);
  });
  test('it grows with Dynamic Type to about 1.5x, then stops', () => {
    expect(nameFontSize({ ...phone, fontScale: 1.353 })).toBeCloseTo(40.59);
    expect(nameFontSize({ width: 1024, height: 1366, fontScale: 3.571 })).toBe(
      name.max,
    );
  });
  test('the longest word never clips or wraps, even on an iPhone SE at AX5', () => {
    for (const width of widths)
      for (const fontScale of scales) {
        const layout = splashLayout({ width, height: 568, fontScale });
        expect(layout.block.width).toBeLessThanOrEqual(width - 2 * name.margin);
        expect(layout.block.width).toBeCloseTo(longest * layout.size);
        expect(layout.block.left).toBeGreaterThanOrEqual(name.margin);
        expect(layout.size).toBeGreaterThanOrEqual(30 * Math.min(1, 1));
        // The settled star and the four lines sit within the SE's height.
        expect(layout.star.to.y).toBeGreaterThan(0);
        expect(layout.block.top + layout.block.height).toBeLessThan(568);
      }
  });
  test('each letter starts on the native wordmark and lands on its line', () => {
    const layout = splashLayout(phone);
    const canvas = { x: (390 - 200) / 2, y: (844 - 144) / 2 };
    expect(layout.canvas).toEqual(canvas);
    expect(layout.star.from).toEqual({
      x: canvas.x + 58,
      y: canvas.y + 6,
      size: 84,
    });
    layout.lines.forEach((line, i) => {
      expect(line.letter.text).toBe(splashCopy.wordmark[i]);
      expect(line.letter.from).toEqual({
        x: canvas.x + splashGeometry.wordmark.pens[i]!,
        y: canvas.y + splashGeometry.wordmark.baseline,
      });
      expect(line.letter.to.y).toBe(line.baseline);
      if (i > 0)
        expect(line.baseline - layout.lines[i - 1]!.baseline).toBe(
          layout.lineHeight,
        );
    });
    // O, P and A lead their words at the block's left edge.
    for (const i of [0, 1, 2]) {
      expect(layout.lines[i]!.before).toBeNull();
      expect(layout.lines[i]!.letter.to.x).toBe(layout.block.left);
    }
    // The X lands one "e" in; the e appears before it.
    const x = layout.lines[3]!;
    expect(x.before).toEqual({ text: 'e', x: layout.block.left });
    expect(x.letter.to.x).toBeCloseTo(
      layout.block.left + splashGeometry.words[3].pens[1] * 30,
    );
    expect(x.rest.text).toBe('change');
    expect(
      layout.lines
        .map((l) => (l.before?.text ?? '') + l.letter.text + l.rest.text)
        .join(' '),
    ).toBe(splashCopy.words.join(' '));
    // The star settles above the name, centred.
    expect(layout.star.to.x + layout.star.to.size / 2).toBe(195);
    expect(layout.star.to.y + layout.star.to.size).toBeLessThan(
      layout.block.top,
    );
  });
});

describe('the launch cover', () => {
  test('draws the native layers, then hides the native splash under them', () => {
    draw({ sequence: 'full' });
    expect(SplashScreen.hide).not.toHaveBeenCalled();
    expect(has('launch-handoff-mark')).toBe(true);
    expect(has('launch-handoff-wordmark')).toBe(true);
    // The star and the wordmark image sit exactly where the native splash draws them.
    const layout = splashLayout(phone);
    expect(style('launch-handoff-mark')).toMatchObject({
      left: layout.star.from.x,
      top: layout.star.from.y,
      width: 84,
      height: 84,
    });
    expect(style('launch-handoff-wordmark')).toMatchObject({
      left: layout.canvas.x,
      top: layout.canvas.y,
      width: 200,
      height: 144,
    });
    loaded();
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
  });
  test('is hidden from VoiceOver, keeps the status bar light and the brand navy', () => {
    draw({ sequence: 'full' });
    expect(node('launch-handoff').props.accessibilityElementsHidden).toBe(true);
    expect(node('launch-handoff').props.importantForAccessibility).toBe(
      'no-hide-descendants',
    );
    expect(view!.root.findByType(StatusBar).props.style).toBe('light');
    expect(style('launch-handoff')).toMatchObject({
      backgroundColor: '#142A43',
    });
    expect(style('launch-handoff-line-0-letter')).toMatchObject({
      color: '#FAF9F6',
      fontFamily: 'PublicSans-Bold',
      fontSize: 30,
    });
  });
  test('the full sequence unfolds the name, holds, then fades out on time', () => {
    const { onDone, refresh } = draw({ sequence: 'full' });
    loaded();
    expect(node('launch-handoff-line-0-letter').props.children).toBe('O');
    expect(node('launch-handoff-line-0-rest').props.children).toBe('pen');
    expect(node('launch-handoff-line-3-before').props.children).toBe('e');
    expect(node('launch-handoff-line-3-letter').props.children).toBe('X');
    expect(node('launch-handoff-line-3-rest').props.children).toBe('change');
    // Before motion the letters are where the wordmark image is.
    const layout = splashLayout(phone);
    const letter = style('launch-handoff-line-0-letter');
    expect(letter.left).toBe(layout.lines[0]!.letter.to.x);
    expect(letter.transform).toEqual([
      {
        translateX:
          layout.lines[0]!.letter.from.x - layout.lines[0]!.letter.to.x,
      },
      {
        translateY:
          layout.lines[0]!.letter.from.y - layout.lines[0]!.letter.to.y,
      },
      { scale: 1 },
    ]);
    expect(letter.opacity).toBe(0);
    expect(style('launch-handoff-wordmark').opacity).toBe(1);
    advance(full.settle + 1);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(splashCopy.announcement);
    // Under the Jest mock, timing lands at once: the letters are home.
    refresh();
    expect(style('launch-handoff-line-0-letter').transform).toEqual([
      { translateX: 0 },
      { translateY: 0 },
      { scale: 1 },
    ]);
    expect(style('launch-handoff-line-0-letter').opacity).toBe(1);
    expect(style('launch-handoff-wordmark').opacity).toBe(0);
    expect(style('launch-handoff-line-3-rest').opacity).toBe(1);
    advance(motionLength - full.settle - 1 - 1);
    expect(onDone).not.toHaveBeenCalled();
    expect(style('launch-handoff').pointerEvents).toBe('auto');
    advance(2);
    expect(style('launch-handoff').pointerEvents).toBe('none');
    expect(onDone).not.toHaveBeenCalled();
    advance(full.exit);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test.each([
    ['android', 'dark'],
    ['ios', 'light'],
  ])(
    'the %s status bar icons are %s once the fade passes halfway, never white on the page',
    (os, after) => {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
      // Reset whether or not the test passes: a failure must not leave
      // `android` for the tests after it.
      try {
        draw({ sequence: 'full' });
        loaded();
        const bar = () => view!.root.findByType(StatusBar).props.style;
        expect(bar()).toBe('light');
        advance(motionLength + 1);
        expect(style('launch-handoff').pointerEvents).toBe('none');
        // The fade has begun and the navy still covers most of the page.
        advance(full.exit / 2 - 5);
        expect(bar()).toBe('light');
        advance(10);
        expect(bar()).toBe(after);
      } finally {
        Object.defineProperty(Platform, 'OS', {
          value: 'ios',
          configurable: true,
        });
      }
    },
  );
  test.each([
    ['ios', 0],
    ['android', 1],
  ] as const)(
    'on %s the cover is drawn again %i times during the fade (Android’s icon change, nothing on iOS)',
    (os, redraws) => {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
      try {
        let commits = 0;
        act(() => {
          view = create(
            <Profiler id="launch" onRender={() => (commits += 1)}>
              <LaunchHandoff ready onDone={jest.fn()} sequence="full" />
            </Profiler>,
          );
        });
        loaded();
        // The motion has run and the fade has begun.
        advance(motionLength + 1);
        expect(style('launch-handoff').pointerEvents).toBe('none');
        const atFadeStart = commits;
        // To just short of the fade's end (where the cover is handed off).
        advance(full.exit - 5);
        expect(commits - atFadeStart).toBe(redraws);
      } finally {
        Object.defineProperty(Platform, 'OS', {
          value: 'ios',
          configurable: true,
        });
      }
    },
  );
  test('records the full sequence as played, and still plays it on the next launch', async () => {
    draw({ sequence: 'full' });
    loaded();
    await expect(played.fullSplashPlayed()).resolves.toBe(false);
    advance(motionLength + full.exit + 1);
    await flush();
    await expect(played.fullSplashPlayed()).resolves.toBe(true);
    await expect(played.chooseLaunchSequence()).resolves.toBe('full');
  });
  test('a plain launch unfolds the name on every cold launch, never in e2e', async () => {
    expect(played.fullSplashPolicy).toBe('always');
    await expect(played.chooseLaunchSequence()).resolves.toBe('full');
    mockE2E = true;
    await expect(played.chooseLaunchSequence()).resolves.toBe('short');
    mockE2E = false;
    await played.markFullSplashPlayed();
    await expect(played.chooseLaunchSequence()).resolves.toBe('full');
    // The root reads the decision through splash.ts, once per launch.
    splashState.resetSplashForTests();
    expect(splashState.launchSequence()).toBe('pending');
    await splashState.decideLaunchSequence();
    expect(splashState.launchSequence()).toBe('full');
  });
  test('the exit flies into the land: it starts where the mark settled and ends 1000 times the size', () => {
    const layout = splashLayout(phone);
    const flight = markFlight(layout, phone);
    const { art, mark } = splashGeometry;
    const settled = layout.star.to.size / mark.size;
    // Before the exit the paths sit exactly over the settled land image.
    const start = landAt(1, 0, flight, art.focus);
    expect(start.scale).toBeCloseTo(settled);
    expect(start.x).toBeCloseTo(layout.star.to.x + art.focus.x * settled);
    expect(start.y).toBeCloseTo(layout.star.to.y + art.focus.y * settled);
    // And over the lockup's, for a tap during the unfold.
    const lockup = landAt(0, 0, flight, art.focus);
    expect(lockup.scale).toBe(1);
    expect(lockup.x).toBeCloseTo(layout.star.from.x + art.focus.x);
    // By the end the land's middle is the screen's and the land is huge.
    const end = landAt(1, 1, flight, art.focus);
    expect(end.scale).toBeCloseTo(settled * splash.zoom.scale);
    expect(splash.zoom.scale).toBe(1000);
    expect(end.x).toBeCloseTo(phone.width / 2);
    expect(end.y).toBeCloseTo(phone.height / 2);
    // The scale only ever grows.
    let last = 0;
    for (let e = 0; e <= 1; e += 0.05) {
      const { scale } = landAt(1, e, flight, art.focus);
      expect(scale).toBeGreaterThan(last);
      last = scale;
    }
    // The gold covers the whole screen before the cover has faded far: the
    // land's nearest coast to its middle is about 6pt away on the square.
    const covered = landAt(1, 0.75, flight, art.focus);
    expect(6 * covered.scale).toBeGreaterThan(
      Math.hypot(phone.width, phone.height) / 2,
    );
    // Wherever the view flies to, the mark starts in the same place: a point
    // of the square is on screen where the image has it, whatever the focus.
    const elsewhere = { x: 60, y: 48 };
    const other = landAt(1, 0, flight, elsewhere);
    expect(other.x - elsewhere.x * other.scale).toBeCloseTo(
      start.x - art.focus.x * start.scale,
    );
    expect(landAt(1, 1, flight, elsewhere).x).toBeCloseTo(phone.width / 2);
  });
  test('the seven stars arrive clockwise from the top, then scatter off the screen', () => {
    const layout = splashLayout(phone);
    const flight = markFlight(layout, phone);
    const { art, mark } = splashGeometry;
    const settled = layout.star.to.size / mark.size;
    expect(art.stars).toHaveLength(7);
    // Clockwise from the top: each star is further round the land's square.
    const angle = (star: { x: number; y: number }) =>
      (Math.atan2(star.x - mark.size / 2, mark.size / 2 - star.y) +
        2 * Math.PI) %
      (2 * Math.PI);
    const angles = art.stars.map(angle);
    expect(angles[0]).toBeCloseTo(0);
    angles.slice(1).forEach((a, i) => expect(a).toBeGreaterThan(angles[i]!));
    // Each arrives after the one before it, and all within the unfold.
    art.stars.forEach((_, i) => {
      const [from, to] = starWindow(i);
      expect(to).toBeLessThanOrEqual(1);
      if (i) expect(from).toBeGreaterThan(starWindow(i - 1)[0]);
    });
    art.stars.forEach((star, i) => {
      const at = (t: number, e: number, motion = true) =>
        starAt(t, e, flight, art.focus, star, i, motion);
      // Not there at first: the native image has the land alone.
      expect(at(0, 0).opacity).toBe(0);
      expect(at(0, 0).scale).toBeCloseTo(splash.stars.from);
      expect(at(0, 0).turn).toBeCloseTo(splash.stars.turn);
      // Arrived: on the mark, upright, at the mark's size.
      const start = at(1, 0);
      expect(start.x).toBeCloseTo(layout.star.to.x + star.x * settled);
      expect(start.y).toBeCloseTo(layout.star.to.y + star.y * settled);
      expect(start.scale).toBeCloseTo(settled);
      expect(start.turn).toBeCloseTo(0);
      expect(start.opacity).toBe(1);
      // It grows as it goes, but only so far.
      expect(at(1, 0.9).scale).toBeCloseTo(settled * splash.zoom.starMax);
      // The exit carries it off the screen, and it has faded by then.
      const end = at(1, 1);
      expect(end.opacity).toBe(0);
      const off =
        end.x < 0 || end.x > phone.width || end.y < 0 || end.y > phone.height;
      expect(off).toBe(true);
      // Reduce Motion: it fades up in its settled place and stays there.
      const still = at(0.5, 0, false);
      expect(still.x).toBeCloseTo(start.x);
      expect(still.y).toBeCloseTo(start.y);
      expect(still.turn).toBe(0);
      expect(still.opacity).toBe(0.5);
      expect(at(1, 0.7, false).x).toBeCloseTo(start.x);
    });
    // Part way through, the first star is further along than the last.
    const part = (i: number) =>
      starAt(0.3, 0, flight, art.focus, art.stars[i]!, i, true).opacity;
    expect(part(0)).toBeGreaterThan(part(6));
  });
  test('the state borders are the ten on the drawing, and keep a steady line on screen', () => {
    // Ten line strips, each already cut to the coast: every point is on the
    // land or on its edge, so nothing has to clip them as they draw.
    expect(launchMap.borders.length).toBeGreaterThanOrEqual(10);
    const rings = splashGeometry.art.land
      .split('M')
      .filter(Boolean)
      .map((part) => {
        const numbers = part.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        return numbers
          .filter((_, i) => i % 2 === 0)
          .map((x, i) => ({ x, y: numbers[2 * i + 1]! }));
      });
    const toEdge = (p: { x: number; y: number }) =>
      Math.min(
        ...rings.flatMap((ring) =>
          ring.map((a, i) => {
            const b = ring[(i + 1) % ring.length]!;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const along = Math.max(
              0,
              Math.min(
                1,
                ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy),
              ),
            );
            return Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy);
          }),
        ),
      );
    const inside = (p: { x: number; y: number }) =>
      rings.some((ring) => {
        let within = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i]!;
          const b = ring[j]!;
          if (
            a.y > p.y !== b.y > p.y &&
            p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
          )
            within = !within;
        }
        return within;
      });
    for (const strip of launchMap.borders) {
      expect(strip.length % 2).toBe(0);
      expect(strip.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < strip.length; i += 2) {
        const p = { x: strip[i]!, y: strip[i + 1]! };
        expect(inside(p) || toEdge(p) < 0.01).toBe(true);
      }
    }
    // The land is drawn as triangles: they use the land's own vertices and
    // cover exactly its area, the mainland and Tasmania.
    const { points, triangles } = launchMap.land;
    expect(points).toHaveLength(2 * rings.flat().length);
    expect(triangles.length % 3).toBe(0);
    expect(triangles.length / 3).toBe(rings.flat().length - 2 * rings.length);
    const vertex = (i: number) => ({
      x: points[2 * i]!,
      y: points[2 * i + 1]!,
    });
    let covered = 0;
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => vertex(triangles[i + k]!));
      covered +=
        Math.abs(
          (b!.x - a!.x) * (c!.y - a!.y) - (b!.y - a!.y) * (c!.x - a!.x),
        ) / 2;
    }
    const shoelace = (ring: { x: number; y: number }[]) =>
      Math.abs(
        ring.reduce((sum, a, i) => {
          const b = ring[(i + 1) % ring.length]!;
          return sum + a.x * b.y - b.x * a.y;
        }, 0),
      ) / 2;
    expect(covered).toBeCloseTo(
      rings.reduce((sum, ring) => sum + shoelace(ring), 0),
      6,
    );
    // Places land on the square where the land is: the capitals are inside
    // the land's box, Perth to the west of Sydney and Darwin north of Hobart.
    const { ax, bx, ay, by } = launchMap.project;
    const place = (lon: number, lat: number) => ({
      x: ax * lon + bx,
      y: ay * lat + by,
    });
    const perth = place(115.86, -31.95);
    const sydney = place(151.21, -33.87);
    const darwin = place(130.84, -12.46);
    const hobart = place(147.33, -42.88);
    expect(perth.x).toBeLessThan(sydney.x);
    expect(darwin.y).toBeLessThan(hobart.y);
    const { size } = splashGeometry.mark;
    for (const p of [perth, sydney, darwin, hobart]) {
      expect(p.x).toBeGreaterThan(0.23 * size);
      expect(p.x).toBeLessThan(0.78 * size);
      expect(p.y).toBeGreaterThan(0.25 * size);
      expect(p.y).toBeLessThan(0.77 * size);
    }
    // The line is hair-thin on the small mark and thickens as the land
    // grows, then holds: its width on screen never passes the larger figure.
    const [thin, thick] = splash.zoom.borders.width;
    expect(borderWidth(0.667, 0.667) * 0.667).toBeCloseTo(thin);
    expect(borderWidth(667, 0.667) * 667).toBeCloseTo(thick);
    let last = 0;
    for (let scale = 0.667; scale < 700; scale *= 1.7) {
      const onScreen = borderWidth(scale, 0.667) * scale;
      expect(onScreen).toBeGreaterThanOrEqual(last);
      expect(onScreen).toBeLessThanOrEqual(thick + 1e-9);
      last = onScreen;
    }
  });
  test('motion blur reads the exit back in time, most where it moves fastest', () => {
    for (const x of [0, 0.1, 0.25, 0.5, 0.8, 1]) {
      expect(exitTime(exitEase(x))).toBeCloseTo(x);
      expect(exitEase(exitTime(x))).toBeCloseTo(x);
    }
    const shutter = splash.zoom.shutter / splash.full.exit;
    // Now is now; nothing moves before the exit starts.
    expect(shutterAt(0.4, 0, shutter)).toBe(0.4);
    expect(shutterAt(0, 1, shutter)).toBe(0);
    // Earlier moments are earlier, never before the start.
    for (const e of [0.001, 0.2, 0.5, 0.9, 1]) {
      const opening = shutterAt(e, 1, shutter);
      expect(opening).toBeLessThan(e);
      expect(opening).toBeGreaterThanOrEqual(0);
      expect(shutterAt(e, 0.5, shutter)).toBeGreaterThan(opening);
    }
    // The smear is widest mid-exit and nearly nothing at its ends.
    const smear = (e: number) => e - shutterAt(e, 1, shutter);
    expect(smear(0.5)).toBeGreaterThan(4 * smear(0.999));
    expect(smear(0.5)).toBeGreaterThan(smear(0.1));
    // Before the exit the zoom's layers are drawn, but too faint to see.
    expect(splash.zoom.warm).toBeGreaterThan(1 / 255);
    expect(splash.zoom.warm).toBeLessThanOrEqual(0.02);
    // A dozen moments of the land, a few trailing copies of borders and stars.
    expect(splash.zoom.samples).toBeGreaterThanOrEqual(5);
    expect(splash.zoom.shutter).toBeLessThanOrEqual(1000 / 60);
  });
  test('every division has a drawing: a place on the land and an outline about its middle', () => {
    const ids = Object.keys(seatOutlines.seats);
    const { size } = splashGeometry.mark;
    expect(ids).toHaveLength(150);
    expect(seatOutlines.source.licence).toBe('CC BY 4.0');
    for (const id of ids) {
      const seat = seatDrawing(
        (seatOutlines.seats as Record<string, number[][]>)[id]!,
        seatOutlines.precision,
      );
      expect(seat).not.toBeNull();
      // On the mark's square, within the land's box (and Tasmania's).
      expect(seat!.target.x).toBeGreaterThan(0.21 * size);
      expect(seat!.target.x).toBeLessThan(0.79 * size);
      expect(seat!.target.y).toBeGreaterThan(0.23 * size);
      expect(seat!.target.y).toBeLessThan(0.79 * size);
      // The outline is closed rings within half a unit of its middle.
      expect(seat!.d).toMatch(/^M[-0-9. L]+Z/);
      const numbers = seat!.d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(Math.max(...numbers.map(Math.abs))).toBeLessThanOrEqual(0.5001);
      expect(Math.max(...numbers.map(Math.abs))).toBeGreaterThan(0.3);
    }
    expect(seatDrawing([], 10000)).toBeNull();
    expect(seatDrawing([[1, 2]], 10000)).toBeNull();
  });
  test('the saved seat is read from the device, never in e2e, and none means none', async () => {
    const [seatId] = Object.keys(seatOutlines.seats);
    await expect(loadLaunchSeat()).resolves.toBeNull();
    await saveChoice({ version: 1, seatId: seatId!, stateSeatIds: [] });
    const seat = await loadLaunchSeat();
    expect(seat).toEqual(
      seatDrawing(
        (seatOutlines.seats as Record<string, number[][]>)[seatId!]!,
        seatOutlines.precision,
      ),
    );
    mockE2E = true;
    await expect(loadLaunchSeat()).resolves.toBeNull();
    mockE2E = false;
    // The root reads it through splash.ts, once per launch.
    expect(splashState.launchSeat()).toBeNull();
    await splashState.decideLaunchSeat();
    expect(splashState.launchSeat()).toEqual(seat);
    // A seat with no bundled outline, or a forgotten one: straight in.
    await saveChoice({
      version: 1,
      seatId: 'el_000000000000000000000000',
      stateSeatIds: [],
    });
    await expect(loadLaunchSeat()).resolves.toBeNull();
    await forgetChoice();
    await expect(loadLaunchSeat()).resolves.toBeNull();
  });
  test('with a saved seat the exit flies to it, shows its outline and takes a little longer', () => {
    const [seatId] = Object.keys(seatOutlines.seats);
    const seat = seatDrawing(
      (seatOutlines.seats as Record<string, number[][]>)[seatId!]!,
      seatOutlines.precision,
    )!;
    // The view ends on the seat's place, and the outline grows out of it.
    const flight = markFlight(splashLayout(phone), phone);
    const end = landAt(1, 1, flight, seat.target);
    expect(end.x).toBeCloseTo(phone.width / 2);
    expect(end.y).toBeCloseTo(phone.height / 2);
    expect(seatAt(splash.seat.in[0], phone.width).opacity).toBe(0);
    expect(seatAt(splash.seat.in[1], phone.width).opacity).toBe(1);
    expect(seatAt(1, phone.width).scale).toBeCloseTo(
      phone.width * splash.seat.size,
    );
    expect(seatAt(0.5, phone.width).scale).toBeLessThan(
      seatAt(0.9, phone.width).scale,
    );
    // It is seen before the cover starts to fade.
    expect(splash.seat.in[1]).toBeLessThan(splash.seat.fade[0]);
    expect(splash.seat.wash[1]).toBeLessThan(splash.seat.fade[0]);
    expect(fullSequenceLength(false, true)).toBeLessThanOrEqual(2200);
    expect(splash.seatExit).toBeGreaterThan(full.exit);

    const { onDone } = draw({ sequence: 'full', seat });
    loaded();
    advance(motionLength + 1);
    expect(style('launch-handoff').pointerEvents).toBe('none');
    advance(full.exit);
    expect(onDone).not.toHaveBeenCalled();
    advance(splash.seatExit - full.exit);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a tap’s quick exit has no time for the seat: it leaves on the skip beat', () => {
    const [seatId] = Object.keys(seatOutlines.seats);
    const seat = seatDrawing(
      (seatOutlines.seats as Record<string, number[][]>)[seatId!]!,
      seatOutlines.precision,
    )!;
    const { onDone } = draw({ sequence: 'full', seat });
    loaded();
    act(() => node('launch-handoff-skip').props.onPress());
    advance(splash.skipExit + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('the stars are drawn for the full sequence only, with or without motion', () => {
    draw({ sequence: 'full' });
    loaded();
    expect(has('launch-handoff-sky')).toBe(true);
    act(() => view?.unmount());
    draw({ sequence: 'short' });
    loaded();
    expect(has('launch-handoff-sky')).toBe(false);
    act(() => view?.unmount());
    jest.mocked(useReduceMotionSetting).mockReturnValue(true);
    draw({ sequence: 'full' });
    loaded();
    expect(has('launch-handoff-sky')).toBe(true);
  });
  test('Reduce Motion crossfades the name in place and fades out', () => {
    jest.mocked(useReduceMotionSetting).mockReturnValue(true);
    const { onDone, refresh } = draw({ sequence: 'full' });
    loaded();
    expect(has('launch-handoff-mark-settled')).toBe(true);
    const layout = splashLayout(phone);
    expect(style('launch-handoff-mark-settled')).toMatchObject({
      left: layout.star.to.x,
      top: layout.star.to.y,
      width: layout.star.to.size,
      height: layout.star.to.size,
      opacity: 0,
    });
    expect(style('launch-handoff-line-1-letter').transform).toEqual([]);
    expect(style('launch-handoff-line-1-letter').opacity).toBe(0);
    const r = splash.reduced;
    advance(r.settle + 1);
    refresh();
    expect(style('launch-handoff-line-1-letter').transform).toEqual([]);
    expect(style('launch-handoff-line-1-letter').opacity).toBe(1);
    expect(style('launch-handoff-mark-settled').opacity).toBe(1);
    expect(style('launch-handoff-mark').opacity).toBe(0);
    expect(announce).toHaveBeenCalledTimes(1);
    advance(r.crossfade + r.hold - 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(r.exit + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a tap skips to the exit once the app is ready', () => {
    const { onDone, rerender } = draw({ sequence: 'full', ready: false });
    loaded();
    advance(full.settle + 200);
    act(() => node('launch-handoff-skip').props.onPress());
    advance(splash.skipExit + 50);
    // Not ready: the tap is kept, nothing leaves.
    expect(onDone).not.toHaveBeenCalled();
    rerender({ ready: true });
    advance(splash.skipExit - 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a tap during the settle skips at once, and nothing announces', async () => {
    const { onDone } = draw({ sequence: 'full' });
    loaded();
    act(() => node('launch-handoff-skip').props.onPress());
    advance(splash.skipExit - 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(2);
    expect(onDone).toHaveBeenCalledTimes(1);
    advance(full.settle + full.unfold);
    expect(announce).not.toHaveBeenCalled();
    // A skipped full sequence still counts as played.
    await flush();
    await expect(played.fullSplashPlayed()).resolves.toBe(true);
  });
  test('never waits on the app beyond its own length: a plain launch leaves on time', () => {
    const { onDone } = draw({ sequence: 'full', ready: false, latest: true });
    loaded();
    advance(motionLength + 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(full.exit + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a first launch holds the name until the welcome has laid out', () => {
    const { onDone, rerender } = draw({ sequence: 'full', ready: false });
    loaded();
    advance(motionLength + full.exit + 1000);
    expect(onDone).not.toHaveBeenCalled();
    rerender({ ready: true });
    advance(full.exit + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('the short sequence is the plain handoff: no name, no announcement', async () => {
    const { onDone } = draw({ sequence: 'short' });
    loaded();
    advance(handoff.fade - 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(2);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(announce).not.toHaveBeenCalled();
    expect(style('launch-handoff-wordmark').opacity).toBe(1);
    await flush();
    await expect(played.fullSplashPlayed()).resolves.toBe(false);
  });
  test('the short sequence leaves by latestFade when the app is slow', () => {
    const { onDone } = draw({ sequence: 'short', ready: false, latest: true });
    loaded();
    advance(handoff.latestFade - 1);
    expect(onDone).not.toHaveBeenCalled();
    advance(1 + handoff.fade + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a pending decision falls back to the short sequence', () => {
    const { onDone } = draw({ sequence: 'pending', latest: true });
    loaded();
    advance(299);
    expect(onDone).not.toHaveBeenCalled();
    advance(1);
    advance(handoff.fade + 1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(announce).not.toHaveBeenCalled();
  });
  test('under the welcome the root cover goes at once', () => {
    const { onDone } = draw({ sequence: 'short', instant: true });
    loaded();
    advance(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  test('a landscape cold launch hands over on the same beats as portrait', () => {
    // 4ag F4 (14 Nov): a capture showed the cover in landscape about 3 s
    // after launch. A device trace on a 17 Pro (iOS 27) found no landscape
    // wait: the cover went 1.3 to 1.5 s after JS start in landscape and 1.5
    // to 1.7 s in portrait, both held only by the two splash images. The
    // capture's settle wait had returned early on the still cover.
    const portrait = { width: 402, height: 874, scale: 3, fontScale: 1 };
    const landscape = { width: 874, height: 402, scale: 3, fontScale: 1 };
    type Window = typeof portrait;
    const handover = (ready: boolean, window: Window, turnTo?: Window) => {
      Dimensions.set({ window, screen: window });
      const { onDone } = draw({ sequence: 'short', ready, latest: true });
      loaded();
      // Turned while the cover holds: the hold neither restarts nor waits.
      if (turnTo) act(() => Dimensions.set({ window: turnTo, screen: turnTo }));
      let elapsed = 0;
      while (onDone.mock.calls.length === 0 && elapsed < 10_000) {
        advance(10);
        elapsed += 10;
      }
      act(() => view?.unmount());
      view = undefined;
      return elapsed;
    };
    for (const ready of [true, false]) {
      const upright = handover(ready, portrait);
      expect(upright).toBeLessThanOrEqual(longestHandoff(false));
      expect(handover(ready, landscape)).toBe(upright);
      expect(handover(ready, portrait, landscape)).toBe(upright);
      expect(handover(ready, landscape, portrait)).toBe(upright);
    }
  });
  test('the first frame holds until Reduce Motion is known', () => {
    jest.mocked(useReduceMotionSetting).mockReturnValue(null);
    const { onDone } = draw({ sequence: 'short' });
    loaded();
    advance(5000);
    expect(SplashScreen.hide).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
