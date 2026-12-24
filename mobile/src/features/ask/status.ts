import type { AskStage, AskStep } from './stream';

/** Start order is retained when an already-running lookup reports again. */
export function runningSteps(
  steps: readonly AskStep[],
  step: AskStep,
): AskStep[] {
  const index = steps.findIndex((running) => running.id === step.id);
  if (step.state !== 'running') return steps.filter((s) => s.id !== step.id);
  if (index < 0) return [...steps, step];
  return steps.map((s, i) => (i === index ? step : s));
}

export function askStatusText(
  stage: AskStage | null,
  steps: readonly AskStep[],
) {
  // Writing is the final status, even if a lookup's completion went missing.
  const step =
    stage === 'Writing the answer'
      ? undefined
      : steps.filter((s) => s.state === 'running').at(-1);
  return step
    ? step.arg
      ? `${step.label}: ${step.arg}`
      : step.label
    : (stage ?? 'Reading your question');
}

/** How many finished lookups the progress block lists before folding. */
export const TRAIL_SHOWN = 4;

/**
 * The lookups that have ended this round, in the order they ended. A lookup
 * that reports its end twice keeps its first place and its latest word.
 */
export function finishedSteps(
  trail: readonly AskStep[],
  step: AskStep,
): AskStep[] {
  if (step.state === 'running') return trail as AskStep[];
  const index = trail.findIndex((done) => done.id === step.id);
  if (index < 0) return [...trail, step];
  return trail.map((done, i) => (i === index ? step : done));
}

/** "Checking annual reports: Treasury", as the status line words it. */
export const stepText = (step: AskStep) =>
  step.arg ? `${step.label}: ${step.arg}` : step.label;

const number = (n: number) => n.toLocaleString('en-AU');

/** What a finished lookup came back with: "12 found", or null when unsaid. */
export function stepOutcome(step: AskStep): string | null {
  if (step.state === 'failed' || step.state === 'error') return 'not available';
  if (step.state !== 'done' || step.results === undefined) return null;
  return step.results ? `${number(step.results)} found` : 'none found';
}

/**
 * What has been found so far. The retrieval's own total is a count of
 * records and is said as one. A lookup's `results` counts whatever it
 * returned (rows of a ranking, passages, people, facts) and two lookups can
 * return the same record, so their sum is worded as results from lookups,
 * never as records. Null until there is something to say.
 */
export function foundText(
  trail: readonly AskStep[],
  reading: number,
): string | null {
  if (reading > 0)
    return `${number(reading)} ${reading === 1 ? 'record' : 'records'} found so far`;
  const counted = trail.filter(
    (step) => step.state === 'done' && step.results !== undefined,
  );
  const results = counted.reduce((sum, step) => sum + (step.results ?? 0), 0);
  if (!results) return null;
  return `${number(results)} ${results === 1 ? 'result' : 'results'} from ${counted.length} ${counted.length === 1 ? 'lookup' : 'lookups'}`;
}

/** A finished lookup as the list draws it and VoiceOver reads it. */
export function trailLine(step: AskStep, separator = ' · '): string {
  const outcome = stepOutcome(step);
  return outcome ? `${stepText(step)}${separator}${outcome}` : stepText(step);
}

/** "3 earlier lookups": the finished lookups the list has folded away. */
export const earlierText = (earlier: number) =>
  `${earlier} earlier ${earlier === 1 ? 'lookup' : 'lookups'}`;

/**
 * The list as one spoken line, naming each lookup it shows: "Checking
 * annual reports: Treasury, 12 found; Checking grants, not available.
 * 23 records found so far".
 */
export function trailLabel(trail: readonly AskStep[], reading: number) {
  const earlier = Math.max(0, trail.length - TRAIL_SHOWN);
  const shown = earlier ? trail.slice(-TRAIL_SHOWN) : trail;
  return [
    [
      ...(earlier ? [earlierText(earlier)] : []),
      ...shown.map((step) => trailLine(step, ', ')),
    ].join('; '),
    foundText(trail, reading),
  ]
    .filter(Boolean)
    .join('. ');
}
