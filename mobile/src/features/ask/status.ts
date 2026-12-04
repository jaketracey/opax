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
 * The records found so far: what the finished lookups returned, or the
 * retrieval's own count where no lookup has said. Null until there is one.
 */
export function foundText(
  trail: readonly AskStep[],
  reading: number,
): string | null {
  const counted = trail.filter((step) => step.results !== undefined);
  const found = counted.length
    ? counted.reduce((sum, step) => sum + (step.results ?? 0), 0)
    : reading;
  if (!found) return null;
  return `${number(found)} ${found === 1 ? 'record' : 'records'} found so far`;
}

/** The finished lookups as one spoken line, for the list's own label. */
export function trailLabel(trail: readonly AskStep[], reading: number) {
  const found = foundText(trail, reading);
  return [
    trail.length
      ? `${trail.length} ${trail.length === 1 ? 'lookup' : 'lookups'} finished`
      : null,
    found,
  ]
    .filter(Boolean)
    .join('. ');
}
