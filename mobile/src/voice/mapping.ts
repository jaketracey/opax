import {
  callStates,
  endReasons,
  failures,
  type AccountDeletion,
  type CodeChallenge,
  type VoiceEvent,
  type VoiceLevels,
  type VoiceResult,
  type VoiceSnapshot,
  type VoiceSource,
  type VoiceStatus,
} from './types';
import { isAskRecordPath } from './source-path';
const invalid = () => {
  throw new Error('Invalid native voice value');
};
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
const boolean = (value: unknown): boolean =>
  typeof value === 'boolean' ? value : invalid();
const integer = (value: unknown): number =>
  Number.isSafeInteger(value) ? (value as number) : invalid();
const seconds = (value: unknown) => {
  const n = integer(value);
  return n >= 0 ? n : invalid();
};
const string = (value: unknown, cap: number): string =>
  typeof value === 'string' && value.length <= cap ? value : invalid();
const member = <T extends string>(value: unknown, choices: readonly T[]): T =>
  choices.includes(value as T) ? (value as T) : invalid();
/** An optional display label: kept when a non-blank string within `cap`, otherwise left out (never fails the source). */
const label = (value: unknown, cap: number): string | undefined =>
  typeof value === 'string' && value.trim() && value.length <= cap
    ? value
    : undefined;
const sourceLabels = [
  ['recordTitle', 880],
  ['speaker', 120],
  ['date', 24],
  ['type', 40],
] as const;
const nullable = <T>(
  value: unknown,
  decode: (value: unknown) => T,
): T | null => (value === null ? null : decode(value));
export function mapStatus(value: unknown): VoiceStatus {
  const v = object(value);
  return {
    enabled: boolean(v.enabled),
    signedIn: boolean(v.signedIn),
    unlimited: nullable(v.unlimited, boolean),
    totalSeconds: nullable(v.totalSeconds, seconds),
    remainingSeconds: seconds(v.remainingSeconds),
    budgetOpen: nullable(v.budgetOpen, boolean),
    ...(v.accountHeld === undefined
      ? {}
      : { accountHeld: boolean(v.accountHeld) }),
    activeSession: nullable(v.activeSession, (value) => {
      const open = object(value);
      return {
        state: member(open.state, [
          'reserved',
          'connecting',
          'active',
          'unknown',
        ]),
        expiresAt: nullable(open.expiresAt, seconds),
      };
    }),
  };
}
export function mapChallenge(value: unknown): CodeChallenge {
  const v = object(value);
  const challengeId = string(v.challengeId, 43);
  if (!/^[A-Za-z0-9_-]{43}$/.test(challengeId) || v.sent !== true)
    return invalid();
  return { sent: true, challengeId };
}
export function mapAppleSignIn(value: unknown) {
  const v = object(value);
  const email = string(v.email, 254);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return invalid();
  if (v.challengeId !== undefined) {
    const { challengeId } = mapChallenge({
      sent: true,
      challengeId: v.challengeId,
    });
    return { kind: 'link' as const, email, challengeId };
  }
  const status = mapStatus(v.status);
  if (!status.signedIn && !status.accountHeld) return invalid();
  return { kind: 'signedIn' as const, email, status };
}
export function mapDeletion(value: unknown): AccountDeletion {
  const v = object(value);
  if (v.deleted !== true || v.signedOut !== true) return invalid();
  return { deleted: true, signedOut: true };
}
export function mapResult<T>(
  value: unknown,
  decode: (value: unknown) => T,
): VoiceResult<T> {
  try {
    const v = object(value);
    if (v.ok === false) return { ok: false, error: member(v.error, failures) };
    if (v.ok !== true) return invalid();
    return { ok: true, value: decode(v.value) };
  } catch {
    return { ok: false, error: 'invalidResponse' };
  }
}
export function mapEvent(value: unknown): VoiceEvent | null {
  try {
    const v = object(value);
    switch (v.type) {
      case 'state':
        return {
          type: 'state',
          state: member(v.state, callStates),
          reason: nullable(v.reason, (value) => member(value, endReasons)),
        };
      case 'mode':
        return {
          type: 'mode',
          mode: member(v.mode, ['listening', 'speaking', 'muted']),
        };
      case 'playback':
        return {
          type: 'playback',
          playback: member(v.playback, ['flowing', 'buffering', 'truncated']),
        };
      case 'remainingTime':
        return { type: 'remainingTime', seconds: seconds(v.seconds) };
      case 'error':
        return { type: 'error', error: member(v.error, failures) };
      case 'status':
        if (v.status === null && v.sessionEnded === true)
          return { type: 'status', status: null, sessionEnded: true };
        return { type: 'status', status: nullable(v.status, mapStatus) };
      case 'transcript': {
        if (!Array.isArray(v.turns) || v.turns.length > 80) return invalid();
        return {
          type: 'transcript',
          turns: v.turns.map((turn) => {
            const t = object(turn);
            return {
              role: member(t.role, ['user', 'agent']),
              id: integer(t.id),
              text: string(t.text, 24000),
            };
          }),
        };
      }
      case 'sources': {
        if (!Array.isArray(v.sources) || v.sources.length > 12)
          return invalid();
        return {
          type: 'sources',
          sources: v.sources.map((source) => {
            const s = object(source);
            const path = string(s.path, 1800);
            // The native allow-list (Evidence.swift, Evidence.kt): a path native
            // keeps but this refused would drop every source in the call.
            if (
              !/^\/(?:doc\/[^/?#]+|bill\/[^/?#]+|subject\/(?:person|party|supplier|donor|recipient|topic|campaigner|agency|electorate)\/[^/?#]+|money(?:\/(?:contracts|grants|donations|receipts|expenses|interests))?|bill-text\/au-federal-[a-z0-9-]+|bills|expenses|budget|sitting|subject\/(?:person|agency|electorate)|official-reports\/(?:annual-reports|agency-reports|integrity|royal-commissions)|register\/(?:gov-advertising|state-bills)|money\/grants\/(?:federal|qld)\/recipient\/[^\/?#]+|declared|search|connections|topics|parties|reports(?:\/[^/?#]+)?|journey\/[^/?#]+|ask)\/?(?:[?#].*)?$/.test(
                path,
              ) ||
              /%[01][0-9a-f]|%7f/i.test(path) ||
              (/^\/ask(?:[/?#]|$)/.test(path) && !isAskRecordPath(path))
            )
              return invalid();
            // Ask's labels when the tool sent them; a bad one is left out.
            const out: VoiceSource = { title: string(s.title, 440), path };
            for (const [key, cap] of sourceLabels) {
              const value = label(s[key], cap);
              if (value !== undefined) out[key] = value;
            }
            return out;
          }),
        };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Two finite levels in [0, 1]; anything else is dropped. */
export function mapLevels(value: unknown): VoiceLevels | null {
  try {
    const v = object(value);
    const level = (n: unknown) =>
      typeof n === 'number' && n >= 0 && n <= 1 ? n : invalid();
    return { input: level(v.input), output: level(v.output) };
  } catch {
    return null;
  }
}

export function mapSnapshot(value: unknown): VoiceSnapshot {
  const v = object(value);
  const transcript = mapEvent({ type: 'transcript', turns: v.transcript });
  const sources = mapEvent({ type: 'sources', sources: v.sources });
  if (transcript?.type !== 'transcript' || sources?.type !== 'sources')
    return invalid();
  return {
    state: member(v.state, callStates),
    reason: nullable(v.reason, (value) => member(value, endReasons)),
    mode: nullable(v.mode, (value) =>
      member(value, ['listening', 'speaking', 'muted']),
    ),
    playback: member(v.playback, ['flowing', 'buffering', 'truncated']),
    remaining: seconds(v.remaining),
    transcript: transcript.turns,
    sources: sources.sources,
    status: nullable(v.status, mapStatus),
  };
}
