/**
 * The launch cover's beats, in milliseconds (shell.md 3, today.md 2).
 * Content is mounted underneath the whole time; the cover is the native
 * splash's own layers (the land and the "OPAX" wordmark on navy), so hiding
 * the native splash under it shows no seam. It is hidden from VoiceOver.
 *
 * Two sequences:
 *
 * - `short` (later cold launches): the lockup holds until the first screen
 *   has laid out, never longer than `handoff.latestFade`, then one crossfade
 *   of `handoff.fade` (motion.launch). Reduce Motion: a cut.
 * - `full` (every cold launch, see played.ts): the four letters of OPAX
 *   unfold into the full name while seven stars arrive around the land,
 *   hold while it is read, then the view flies into the land past its state
 *   borders as the stars scatter and the field fades to the app
 *   (`splash.zoom`). A reader with a saved seat flies to it and sees its
 *   outline (`splash.seat`). Never longer than `splash.full` adds up to (or
 *   `seatExit` in place of its exit), plus any wait for the first screen; a
 *   tap skips to the exit as soon as the app is ready. Reduce Motion: the
 *   name crossfades in place of the unfold and the exit is a plain fade.
 *
 * On a first launch the cover waits for the welcome's first layout, with
 * `handoff.splashFailsafe` as the ceiling. Warm launches (the app returning
 * from the background) never mount a cover at all.
 */
export const handoff = {
  fade: 240,
  latestFade: 400,
  reducedFade: 0,
  /** Hide the splash regardless after this long (never trap anyone). */
  splashFailsafe: 4000,
} as const;

export const splash = {
  /** The name unfolds: settle, unfold, hold, exit. 2.0 s. */
  full: { settle: 100, unfold: 800, hold: 350, exit: 750 },
  /**
   * The exit when it ends on the reader's own seat (seat.ts): a little
   * longer, so the seat is seen before the app. 2.2 s in all.
   */
  seatExit: 950,
  /** Reduce Motion: a crossfade in place of the unfold. 1.35 s. */
  reduced: { settle: 100, crossfade: 300, hold: 650, exit: 300 },
  /** The exit after a tap. */
  skipExit: 250,
  /**
   * Choreography windows, as fractions of `full.unfold`. A line's window
   * starts `stagger` later than the line above it.
   */
  stagger: 0.08,
  windows: {
    /** The wordmark image dissolves into the live letters it matches. */
    swap: [0, 0.1],
    /** The land rises and settles above the name. */
    star: [0, 0.8],
    /** A letter travels from the wordmark to its line. */
    letter: [0, 0.62],
    /** The rest of a word fades in beside its letter. */
    rest: [0.42, 0.78],
  },
  /**
   * The seven stars arrive around the land, clockwise from the top, as the
   * promo film's mark does: each grows from `from` of its size, turns in
   * from `turn` and fades up. `window` is the first star's, as a fraction of
   * the unfold; each later star starts `stagger` after the one before.
   */
  stars: {
    window: [0.04, 0.5],
    stagger: 0.07,
    from: 0.3,
    turn: -Math.PI / 4,
  },
  /**
   * The exit's zoom: the view flies into the land while the seven stars
   * scatter past. Windows are fractions of the exit.
   */
  zoom: {
    /** How large the land is drawn by the end, as a multiple. */
    scale: 1000,
    /** The place the view flies to drifts to the middle of the screen. */
    drift: [0, 0.7],
    /** The whole cover fades to the app. */
    fade: [0.45, 1],
    /** The name fades and lifts toward the reader first. */
    name: [0, 0.18],
    nameScale: 1.12,
    /**
     * The stars keep their places around the land, so they fly out past the
     * edges as it grows. Each grows more slowly than the land (the land's
     * scale to this power), turns, and has faded by the time the gold fills
     * the screen.
     */
    starGrow: 0.6,
    /**
     * And never past this many times its settled size (about 70pt across
     * for the largest): a star still on screen late in the exit, beside a
     * seat near the coast, stays a small shape Skia draws on the GPU.
     */
    starMax: 9,
    starTurn: Math.PI / 2,
    starFade: [0.5, 0.9],
    /**
     * The state and territory borders appear on the land as it starts to
     * grow. Their line is `width[0]` points on screen at first and thickens
     * to `width[1]` by the time the land is `widthBy` times its size.
     */
    borders: { in: [0.03, 0.2], width: [0.35, 1.5], widthBy: 16 },
    /**
     * Motion blur. Each frame draws the land as it was at `samples` moments
     * across a shutter of `shutter` ms, so a fast edge smears and a slow one
     * stays sharp. Borders and stars trail fainter copies of themselves, at
     * these opacities: the stars' across the whole shutter, the borders'
     * across `borderShutter` of it, close enough to read as one soft line.
     *
     * `warm`: before the exit starts, the land and borders are already drawn
     * at this opacity, out of sight under the land's image, so the first
     * frame of the exit compiles nothing and does not stall.
     */
    shutter: 12,
    samples: 12,
    trail: [0.4, 0.24, 0.13, 0.06],
    borderShutter: 0.3,
    starTrail: [0.4, 0.2],
    warm: 0.01,
  },
  /**
   * The exit when the reader has a saved seat: the view flies to the seat's
   * place on the land, the gold washes over the screen, and the seat's own
   * outline grows out of that place before the cover fades. Windows are
   * fractions of `seatExit`.
   */
  seat: {
    /** The gold covers the coast and the borders. */
    wash: [0.36, 0.56],
    /** The seat's outline fades up and grows to `size` of the shorter side. */
    in: [0.4, 0.58],
    grow: [0.4, 0.96],
    from: 0.22,
    size: 0.6,
    /** The whole cover fades to the app. */
    fade: [0.74, 1],
  },
} as const;

export type SplashSequence = 'full' | 'short';

/**
 * The full sequence's length when nothing waits on the app, in ms. `seat`:
 * the exit ends on the reader's saved seat.
 */
export function fullSequenceLength(reduced: boolean, seat = false): number {
  if (reduced) {
    const r = splash.reduced;
    return r.settle + r.crossfade + r.hold + r.exit;
  }
  const f = splash.full;
  return f.settle + f.unfold + f.hold + (seat ? splash.seatExit : f.exit);
}

/** When the short fade starts, in ms after the cover is drawn, given readiness. */
export function fadeStart(readyAt: number, reduced: boolean): number {
  return Math.max(0, reduced ? readyAt : Math.min(handoff.latestFade, readyAt));
}

/** The longest a returning launch's short handoff can last. */
export function longestHandoff(reduced: boolean): number {
  return handoff.latestFade + (reduced ? handoff.reducedFade : handoff.fade);
}

/**
 * The splash image, in points (scripts/render-splash.swift): a 200 x 144
 * image centred on the screen, as the native splash draws it.
 */
export const lockup = { width: 200, height: 144 } as const;
