export const callStates = [
  'idle',
  'checking',
  'unavailable',
  'ready',
  'reserving',
  'connecting',
  'live',
  'ending',
  'ended',
  'failed',
] as const;
export type CallState = (typeof callStates)[number];
export const failures = [
  'signedOut',
  'disabled',
  'allowanceExhausted',
  'budgetClosed',
  'capacity',
  'rateLimited',
  'callOpen',
  'forbidden',
  'unavailable',
  'network',
  'policy',
  'unsupportedFormat',
  'audio',
  'queueOverflow',
  'microphoneDenied',
  'consentRequired',
  'timeout',
  'invalidResponse',
  'cancelled',
  'statusChecking',
  'deletionVerificationFailed',
] as const;
export type VoiceFailure = (typeof failures)[number];
export const endReasons = [
  'user',
  'interruption',
  'background',
  'mediaReset',
  'provider',
  'deadline',
  'network',
  'consentWithdrawn',
  'allowanceExhausted',
  'budgetClosed',
  'callLimit',
  'failed',
] as const;
export type EndReason = (typeof endReasons)[number];
export type VoiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: VoiceFailure };
export type VoiceStatus = {
  enabled: boolean;
  signedIn: boolean;
  unlimited: boolean | null;
  totalSeconds: number | null;
  remainingSeconds: number;
  activeSession: {
    state: 'reserved' | 'connecting' | 'active' | 'unknown';
    expiresAt: number | null;
  } | null;
  budgetOpen: boolean | null;
  /**
   * This iPhone holds an account session the server has not revoked. Voice
   * can refuse a member (a disabled one) whose account can still be signed
   * out and deleted. Absent from older native builds.
   */
  accountHeld?: boolean;
};
export type CodeChallenge = { sent: boolean; challengeId: string };
export type AccountDeletion = { deleted: boolean; signedOut: boolean };
export type TranscriptTurn = {
  role: 'user' | 'agent';
  id: number;
  text: string;
};
/**
 * A record the call cited: a title and a validated OPAX path always, and
 * Ask's labels when the voice tool sends them (im/voice-ask): the plain
 * record title, the speaker or body, the date (a day, month, year or short
 * label such as "1999–2026") and the record type ("Speech", "Pay record").
 * The Worker sends `record_title` and `url`; native projects these as
 * `recordTitle` and a validated `path`. Older payloads have title and path only.
 */
export type VoiceSource = {
  title: string;
  path: string;
  recordTitle?: string;
  speaker?: string;
  date?: string;
  type?: string;
};
/**
 * Coarse loudness for the call screen's animation, about 15 a second while
 * live: 0 is -60 dBFS or quieter, 1 is full scale. Never audio.
 */
export type VoiceLevels = { input: number; output: number };
export type VoiceEvent =
  | { type: 'state'; state: CallState; reason: EndReason | null }
  | { type: 'mode'; mode: 'listening' | 'speaking' | 'muted' }
  | { type: 'playback'; playback: 'flowing' | 'buffering' | 'truncated' }
  | { type: 'transcript'; turns: TranscriptTurn[] }
  | { type: 'sources'; sources: VoiceSource[] }
  | { type: 'remainingTime'; seconds: number }
  | { type: 'error'; error: VoiceFailure }
  | { type: 'status'; status: VoiceStatus | null; sessionEnded?: true };

export type VoiceSnapshot = {
  state: CallState;
  reason: EndReason | null;
  mode: 'listening' | 'speaking' | 'muted' | null;
  playback: 'flowing' | 'buffering' | 'truncated';
  remaining: number;
  transcript: TranscriptTurn[];
  sources: VoiceSource[];
  status: VoiceStatus | null;
};
