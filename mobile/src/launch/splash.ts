import * as SplashScreen from 'expo-splash-screen';
import { chooseLaunchSequence } from './played';
import type { LaunchSeat } from './seat';
import { handoff, type SplashSequence } from './timing';

// Keep the native splash until the handoff has drawn the same layers on top
// of it (src/launch/LaunchHandoff.tsx), so the swap has no seam. Imported once
// by the root layout, before anything renders.
let hidden = false;
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function hideNativeSplash() {
  if (hidden) return;
  hidden = true;
  SplashScreen.hide();
}

/**
 * When the launch cover may fade (shell.md 3, today.md 2.3). The root
 * decides once per launch whether the welcome is due; until then nothing
 * releases, so the reader never sees a frame of Today before the welcome.
 *
 * - `holdSplashForWelcome()`: the welcome is due. Only the welcome's first
 *   layout (`releaseSplash('welcome')`) or the failsafe release the cover.
 * - `decideSplashPlain()`: no welcome. Today's first layout, including skeletons,
 *   (`releaseSplash('today')`) release it, or the handoff's own
 *   `latestFade`, whichever comes first.
 */
export type SplashReason = 'today' | 'welcome' | 'failsafe';
type Phase = 'pending' | 'plain' | 'welcome';
let phase: Phase = 'pending';
const signals: Record<SplashReason, boolean> = {
  today: false,
  welcome: false,
  failsafe: false,
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function holdSplashForWelcome() {
  if (phase === 'welcome') return;
  phase = 'welcome';
  emit();
}
export function decideSplashPlain() {
  if (phase !== 'pending') return;
  phase = 'plain';
  emit();
}
export function releaseSplash(reason: SplashReason) {
  if (signals[reason]) return;
  signals[reason] = true;
  emit();
}
export function splashPhase(): Phase {
  return phase;
}
/** The cover may fade now. */
export function splashReleased(): boolean {
  return (
    signals.failsafe ||
    (phase === 'plain' && signals.today) ||
    (phase === 'welcome' && signals.welcome)
  );
}
export function subscribeSplash(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/**
 * Which sequence a plain (returning) cold launch plays (played.ts): read
 * once per launch by the root layout, beside the first-launch check. The
 * first frame is the same either way, so the cover draws at once and only
 * motion waits on the answer. A read that fails plays the short sequence.
 */
export type LaunchSequence = 'pending' | SplashSequence;
let sequence: LaunchSequence = 'pending';
let choosing: Promise<void> | null = null;
export function decideLaunchSequence(): Promise<void> {
  choosing ??= chooseLaunchSequence()
    .catch((): SplashSequence => 'short')
    .then((chosen) => {
      sequence = chosen;
      emit();
    });
  return choosing;
}
export function launchSequence(): LaunchSequence {
  return sequence;
}

/**
 * The reader's saved seat, for the end of the full sequence's exit (seat.ts):
 * read once per launch, beside the sequence. Null until it is known and when
 * there is none; the exit starts well over a second after the read, and one
 * that starts first flies straight in. seat.ts is loaded here, not at the
 * top, so nothing it imports runs before the splash is held.
 */
let seat: LaunchSeat | null = null;
let seating: Promise<void> | null = null;
export function decideLaunchSeat(): Promise<void> {
  seating ??= Promise.resolve()
    .then(() =>
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('./seat') as typeof import('./seat')).loadLaunchSeat(),
    )
    .catch(() => null)
    .then((found) => {
      if (!found) return;
      seat = found;
      emit();
    });
  return seating;
}
export function launchSeat(): LaunchSeat | null {
  return seat;
}

/** Tests only. */
export function resetSplashForTests() {
  phase = 'pending';
  signals.today = signals.welcome = signals.failsafe = false;
  sequence = 'pending';
  choosing = null;
  seat = null;
  seating = null;
  listeners.clear();
}

// If the handoff never draws (fonts or the image fail), never leave anyone
// on the splash.
const failsafe = setTimeout(() => {
  hideNativeSplash();
  releaseSplash('failsafe');
}, handoff.splashFailsafe);

// Node tests may finish while the native failsafe remains armed.
(failsafe as ReturnType<typeof setTimeout> & { unref?: () => void }).unref?.();
