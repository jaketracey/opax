/** The status line's words, exactly as drawn (journeys/ask.md 9). */
export type AskStage =
  | 'Reading your question'
  | 'Searching the record'
  | 'Reviewing the evidence'
  | 'Writing the answer'
  | 'Searching again';
export type AskStep = {
  id: string;
  label: string;
  arg?: string;
  state: 'running' | 'done' | 'failed' | 'error';
  /** How many records a finished lookup returned, where the Worker says. */
  results?: number;
};
export type StreamHandlers = {
  /** A parsed stage/step or answer token, never a raw chunk or keep-alive. */
  progress?: () => void;
  stage: (stage: AskStage) => void;
  step?: (step: AskStep) => void;
  delta: (text: string) => void;
  retry: () => void;
  /** How many records were found: a count, never their titles. */
  reading?: (count: number) => void;
};

function parseStep(value: unknown): AskStep | 'review' | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { label, arg, state, results, tool } = value as Record<string, unknown>;
  // The Worker numbers its lookups (1, 2, 3); older fixtures name them.
  const raw = (value as Record<string, unknown>).id;
  const id =
    typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0
      ? String(raw)
      : raw;
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    typeof label !== 'string' ||
    !label.trim() ||
    (arg !== undefined && (typeof arg !== 'string' || arg.length > 40)) ||
    typeof state !== 'string' ||
    !['running', 'done', 'failed', 'error'].includes(state)
  )
    return null;
  // The research loop checks a proposed answer, selection or decline and
  // can ask for another draft. Those attempts aren't source lookups. Either
  // the tool or the Worker's label is enough: older streams send no tool, and
  // a tool renamed on the Worker still carries its label.
  if (
    tool === 'answer' ||
    tool === 'finish' ||
    tool === 'decline' ||
    label === 'Checking the answer' ||
    label === 'Selecting record facts' ||
    label === 'Checking record coverage'
  )
    return 'review';
  return {
    id,
    label,
    ...(arg ? { arg } : {}),
    state: state as AskStep['state'],
    ...(typeof results === 'number' &&
    Number.isSafeInteger(results) &&
    results >= 0
      ? { results }
      : {}),
  };
}
export type AskReason =
  | 'stall'
  | 'deadline'
  | 'network'
  | 'server'
  | 'no_answer';
/**
 * The short wait when a rate-limit response's Retry-After is missing,
 * unreadable or a date already past.
 */
export const busyWait = 30_000;
/**
 * The longest rate-limit wait the app honours or counts down: 120 s.
 * The Worker sends Retry-After: 60 (portal/src/index.ts, rateLimited), so the
 * cap leaves room for that to double. A bad header (an hour, a far-future
 * date, a proxy's own value) can never hold Try again back for more than
 * two minutes, the same budget as an answer's pre-text deadline
 * (transport.ts ASK_DEADLINE_MS). If the limit still holds when the cap
 * ends, the next try costs one request and brings a fresh countdown.
 */
export const retryAfterCap = 120_000;
export class AskFailure extends Error {
  constructor(
    public code:
      | 'rate-limited'
      | 'blocked'
      | 'offline'
      | 'timeout'
      | 'partial'
      | 'empty'
      | 'cancelled'
      | 'invalid',
    message: string,
    public reason: AskReason | undefined = code === 'cancelled'
      ? undefined
      : code === 'offline'
        ? 'network'
        : code === 'timeout'
          ? 'stall'
          : code === 'empty'
            ? 'no_answer'
            : 'server',
    /** Absolute device-clock deadline, kept with the failure across remounts. */
    public retryAt: number | undefined = code === 'rate-limited'
      ? Date.now() + busyWait
      : undefined,
  ) {
    super(message);
  }
}
// Incremental framing accepts split UTF-8, CRLF and multi-line SSE data.
export class AskStream {
  private buffer = '';
  private final: unknown;
  private completed = false;
  private shown = false;
  constructor(private on: StreamHandlers) {}
  get done() {
    return this.completed;
  }
  push(text: string, end = false) {
    this.buffer += text;
    let match: RegExpExecArray | null;
    while ((match = /\r?\n\r?\n/.exec(this.buffer))) {
      const block = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      this.dispatch(block);
    }
    if (end && this.buffer.trim()) {
      this.dispatch(this.buffer);
      this.buffer = '';
    }
  }
  private dispatch(block: string) {
    if (this.completed) return;
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:'))
        data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return;
    let v: Record<string, unknown>;
    try {
      v = JSON.parse(data.join('\n'));
    } catch {
      return;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return;
    if (event === 'done') {
      this.final = v;
      this.completed = true;
    } else if (event === 'error')
      throw new AskFailure(
        this.shown ? 'partial' : 'invalid',
        'The answer stream failed.',
      );
    else if (event === 'delta' && typeof v.text === 'string') {
      if (v.text.trim()) {
        this.shown = true;
        this.on.progress?.();
      }
      this.on.delta(v.text);
    } else if (event === 'retry') {
      this.shown = false;
      this.on.retry();
      this.on.stage('Searching again');
    } else if (event === 'status') {
      if (v.phase === 'step') {
        const step = parseStep(v.step);
        if (step) {
          this.on.progress?.();
          if (this.shown) return;
          if (step === 'review') this.on.stage('Reviewing the evidence');
          else this.on.step?.(step);
        }
      } else if (v.phase === 'reading') {
        // A heartbeat on every research turn, even before the first tool.
        // Keep the stall timer alive without moving the visible stage.
        this.on.progress?.();
      } else if (v.phase === 'searching' || v.phase === 'writing') {
        this.on.progress?.();
        if (!this.shown)
          this.on.stage(
            v.phase === 'writing'
              ? 'Writing the answer'
              : 'Searching the record',
          );
      } else if (v.phase === 'retrieved') {
        this.on.progress?.();
        if (this.shown || !Array.isArray(v.sources)) return;
        // `sources` is a short preview; `total` is how many were retrieved.
        const count =
          typeof v.total === 'number' &&
          Number.isSafeInteger(v.total) &&
          v.total >= v.sources.length
            ? v.total
            : v.sources.length;
        this.on.reading?.(count);
        if (count > 0) this.on.stage('Reviewing the evidence');
      }
    }
  }
  result() {
    // "Stopped partway" only when words are on screen to have stopped.
    if (!this.completed)
      throw this.shown
        ? new AskFailure('partial', 'The answer stream ended early.')
        : new AskFailure('invalid', 'No answer came back.');
    return this.final;
  }
}
