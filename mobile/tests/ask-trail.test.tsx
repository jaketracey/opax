// What Ask is doing while it researches: the lookups that have ended, what
// each came back with and the records found so far, built from the stream
// events the Worker already sends. Every name and figure here is invented.
import { act, create } from 'react-test-renderer';
import { Text, textContent } from '../src/design/text';
import { AskTrail } from '../src/features/ask/AskTrail';
import { AskController } from '../src/features/ask/controller';
import {
  AskStream,
  type AskStep,
  type StreamHandlers,
} from '../src/features/ask/stream';
import {
  TRAIL_SHOWN,
  askStatusText,
  finishedSteps,
  foundText,
  stepOutcome,
  trailLabel,
} from '../src/features/ask/status';

const frame = (value: unknown) =>
  `event: status\ndata: ${JSON.stringify(value)}\n\n`;
const handlers = () => ({
  stage: jest.fn(),
  step: jest.fn(),
  delta: jest.fn(),
  retry: jest.fn(),
  reading: jest.fn(),
});
const done = (id: string, label: string, results?: number): AskStep => ({
  id,
  label,
  state: 'done',
  ...(results === undefined ? {} : { results }),
});

test('the Worker’s numbered lookups are read, with their result counts', () => {
  const on = handlers();
  const stream = new AskStream(on);
  // As portal/src/agentic-ask.ts sends them: a number for `id`, extra fields.
  stream.push(
    frame({
      phase: 'step',
      step: {
        id: 1,
        label: 'Checking annual reports',
        arg: 'Treasury',
        state: 'running',
        tool: 'annual_reports',
        round: 1,
      },
    }),
  );
  stream.push(
    frame({
      phase: 'step',
      step: {
        id: 1,
        label: 'Checking annual reports',
        arg: 'Treasury',
        state: 'done',
        ms: 412,
        tool: 'annual_reports',
        round: 1,
        results: 12,
      },
    }),
  );
  expect(on.step.mock.calls.map(([step]) => step)).toEqual([
    {
      id: '1',
      label: 'Checking annual reports',
      arg: 'Treasury',
      state: 'running',
    },
    {
      id: '1',
      label: 'Checking annual reports',
      arg: 'Treasury',
      state: 'done',
      results: 12,
    },
  ]);
});

test.each([-1, 1.5, '12', null, {}])(
  'a result count that is not a whole number is left out: %j',
  (results) => {
    const on = handlers();
    new AskStream(on).push(
      frame({
        phase: 'step',
        step: { id: 2, label: 'Checking contracts', state: 'done', results },
      }),
    );
    expect(on.step).toHaveBeenCalledWith({
      id: '2',
      label: 'Checking contracts',
      state: 'done',
    });
  },
);

test('the retrieval’s total is the count, not its four-row preview', () => {
  const on = handlers();
  const stream = new AskStream(on);
  stream.push(
    frame({ phase: 'retrieved', sources: [{}, {}, {}, {}], total: 23 }),
  );
  expect(on.reading).toHaveBeenLastCalledWith(23);
  // An older Worker sends no total; a nonsense one is ignored.
  stream.push(frame({ phase: 'retrieved', sources: [{}, {}] }));
  expect(on.reading).toHaveBeenLastCalledWith(2);
  stream.push(frame({ phase: 'retrieved', sources: [{}, {}], total: 1 }));
  expect(on.reading).toHaveBeenLastCalledWith(2);
  stream.push(frame({ phase: 'retrieved', sources: [{}], total: 'many' }));
  expect(on.reading).toHaveBeenLastCalledWith(1);
});

test('finished lookups keep the order they ended in and what they found', () => {
  let trail: AskStep[] = [];
  trail = finishedSteps(trail, {
    id: '1',
    label: 'Searching Hansard',
    state: 'running',
  });
  expect(trail).toEqual([]);
  trail = finishedSteps(trail, done('2', 'Checking contracts', 3));
  trail = finishedSteps(trail, done('1', 'Searching Hansard', 1204));
  trail = finishedSteps(trail, {
    id: '3',
    label: 'Checking grants',
    state: 'failed',
  });
  // A repeated end keeps its place.
  trail = finishedSteps(trail, done('2', 'Checking contracts', 4));
  expect(trail.map((step) => step.id)).toEqual(['2', '1', '3']);
  expect(trail.map(stepOutcome)).toEqual([
    '4 found',
    '1,204 found',
    'not available',
  ]);
  expect(stepOutcome(done('4', 'Reading a bill'))).toBeNull();
  expect(stepOutcome(done('5', 'Checking grants', 0))).toBe('none found');
  // A lookup's count is rows, passages, people or facts: never "records".
  expect(foundText(trail, 0)).toBe('1,208 results from 2 lookups');
  expect(trailLabel(trail, 0)).toBe(
    'Checking contracts, 4 found; Searching Hansard, 1,204 found; Checking grants, not available. 1,208 results from 2 lookups',
  );
});

test('the retrieval’s total is the records found; lookup counts are worded as results', () => {
  expect(foundText([], 0)).toBeNull();
  expect(foundText([], 1)).toBe('1 record found so far');
  expect(foundText([done('1', 'Reading a bill')], 7)).toBe(
    '7 records found so far',
  );
  // The retrieval's own total wins over the lookups' sum.
  expect(foundText([done('1', 'Counting by speaker', 20)], 7)).toBe(
    '7 records found so far',
  );
  expect(foundText([done('1', 'Counting by speaker', 20)], 0)).toBe(
    '20 results from 1 lookup',
  );
  expect(foundText([done('1', 'Checking grants', 1)], 0)).toBe(
    '1 result from 1 lookup',
  );
  expect(foundText([done('1', 'Checking grants', 0)], 0)).toBeNull();
  expect(trailLabel([done('1', 'Reading a bill')], 0)).toBe('Reading a bill');
});

function draw(trail: AskStep[], reading = 0) {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<AskTrail trail={trail} reading={reading} />);
  });
  const lines = () =>
    tree.root
      .findAll(
        (n) =>
          n.type === Text &&
          typeof n.props.testID === 'string' &&
          /^ask-trail-(?:step|earlier|found)/.test(n.props.testID),
      )
      .map((n) => textContent(n.props.children));
  return { tree, lines };
}

test('nothing is drawn until a lookup ends or records are counted', () => {
  expect(draw([]).tree.toJSON()).toBeNull();
});

test('the list names each finished lookup, then the records found', () => {
  const { tree, lines } = draw([
    { ...done('1', 'Checking annual reports', 12), arg: 'Treasury' },
    { id: '2', label: 'Checking grants', state: 'failed' },
    done('3', 'Reading a bill'),
  ]);
  expect(lines()).toEqual([
    'Checking annual reports: Treasury · 12 found',
    'Checking grants · not available',
    'Reading a bill',
    '12 results from 1 lookup',
  ]);
  const list = tree.root.findByProps({ testID: 'ask-trail' });
  expect(list.props.accessible).toBe(true);
  expect(list.props.accessibilityLiveRegion).toBe('none');
  // The spoken line names each lookup, not only how many there were.
  expect(list.props.accessibilityLabel).toBe(
    'Checking annual reports: Treasury, 12 found; Checking grants, not available; Reading a bill. 12 results from 1 lookup',
  );
  expect(JSON.stringify(tree.toJSON())).not.toMatch(/—/);
});

test('a long run keeps the latest lookups and counts the rest', () => {
  const trail = Array.from({ length: TRAIL_SHOWN + 3 }, (_, i) =>
    done(String(i + 1), `Searching Hansard ${i + 1}`, 2),
  );
  const { lines } = draw(trail);
  expect(lines()).toEqual([
    '3 earlier lookups',
    ...trail.slice(-TRAIL_SHOWN).map((step) => `${step.label} · 2 found`),
    `${(TRAIL_SHOWN + 3) * 2} results from ${TRAIL_SHOWN + 3} lookups`,
  ]);
  expect(trailLabel(trail, 30)).toBe(
    [
      '3 earlier lookups; ' +
        trail
          .slice(-TRAIL_SHOWN)
          .map((step) => `${step.label}, 2 found`)
          .join('; '),
      '30 records found so far',
    ].join('. '),
  );
  expect(draw(trail.slice(0, TRAIL_SHOWN + 1)).lines()[0]).toBe(
    '1 earlier lookup',
  );
});

test('the controller keeps the round’s finished lookups through writing and drops them on a retry', async () => {
  let on!: StreamHandlers;
  const controller = new AskController({
    post: async (_path, _body, signal, given) => {
      on = given!;
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('cancelled'))),
      );
    },
    read: () => ({ v: 1, active: null, chats: [] }),
    save: async () => {},
    id: () => 'fixture',
    now: () => 0,
  });
  const pending = controller.submit('What did the agency report?');
  expect(controller.snapshot().trail).toEqual([]);
  const stream = new AskStream(on);
  const step = (id: number, state: string, results?: number) =>
    frame({
      phase: 'step',
      step: { id, label: 'Checking annual reports', state, results },
    });
  stream.push(step(1, 'running'));
  stream.push(step(2, 'running'));
  expect(askStatusText(null, controller.snapshot().steps)).toBe(
    'Checking annual reports',
  );
  stream.push(step(2, 'done', 5));
  stream.push(step(1, 'done', 9));
  expect(controller.snapshot().steps).toEqual([]);
  expect(controller.snapshot().trail.map((s) => [s.id, s.results])).toEqual([
    ['2', 5],
    ['1', 9],
  ]);
  stream.push(frame({ phase: 'writing' }));
  expect(controller.snapshot()).toMatchObject({ stage: 'Writing the answer' });
  expect(controller.snapshot().trail).toHaveLength(2);
  stream.push('event: retry\ndata: {}\n\n');
  expect(controller.snapshot().trail).toEqual([]);
  controller.cancel();
  await pending.catch(() => undefined);
});

test('research heartbeats and rejected drafts never replace the live lookup or crowd out the sources', async () => {
  let on!: StreamHandlers;
  const controller = new AskController({
    post: async (_path, _body, signal, given) => {
      on = given!;
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('cancelled'))),
      );
    },
    read: () => ({ v: 1, active: null, chats: [] }),
    save: async () => {},
    id: () => 'fixture',
    now: () => 0,
  });
  const pending = controller.submit('What did they say about housing supply?');
  const progress = jest.fn();
  const stream = new AskStream({ ...on, progress });
  const status = () => {
    const { stage, steps } = controller.snapshot();
    return askStatusText(stage, steps);
  };
  const push = (step: object) => stream.push(frame({ phase: 'step', step }));
  stream.push(frame({ phase: 'searching' }));
  stream.push(frame({ phase: 'reading' }));
  expect(status()).toBe('Searching the record');
  const source = {
    id: 8,
    tool: 'search',
    label: 'Reading source passages',
    arg: 'housing supply',
  };
  push({ ...source, state: 'running' });
  stream.push(frame({ phase: 'reading' }));
  stream.push('event: delta\ndata: {"text":" "}\n\n');
  expect(status()).toBe('Reading source passages: housing supply');
  progress.mockClear();
  for (const id of [9, 10, 11]) {
    const check = { id, label: 'Checking the answer', tool: 'answer' };
    push({ ...check, state: 'running' });
    push({ ...check, state: 'failed' });
    stream.push(frame({ phase: 'reading' }));
  }
  expect(progress).toHaveBeenCalledTimes(9);
  expect(status()).toBe('Reading source passages: housing supply');
  push({ ...source, state: 'done', results: 5 });
  expect(status()).toBe('Reviewing the evidence');
  push({ id: 12, label: 'Checking the answer', state: 'failed' });
  // Either name is enough: a new label on a known check, or a new tool name.
  push({
    id: 15,
    tool: 'answer',
    label: 'Checking the draft',
    state: 'failed',
  });
  push({
    id: 16,
    tool: 'compose',
    label: 'Checking the answer',
    state: 'failed',
  });
  push({
    id: 13,
    tool: 'finish',
    label: 'Selecting record facts',
    state: 'done',
    results: 1,
  });
  push({
    id: 14,
    tool: 'decline',
    label: 'Checking record coverage',
    state: 'error',
  });
  const { trail } = controller.snapshot();
  expect(trail).toHaveLength(1);
  expect(trailLabel(trail, 0)).toBe(
    'Reading source passages: housing supply, 5 found. 5 results from 1 lookup',
  );
  stream.push(frame({ phase: 'writing' }));
  stream.push(frame({ phase: 'reading', words: 20 }));
  expect(status()).toBe('Writing the answer');
  push({ id: 15, label: 'Reading a bill', state: 'running' });
  expect(status()).toBe('Reading a bill');
  push({ id: 15, label: 'Reading a bill', state: 'error', results: 99 });
  expect(trailLabel(controller.snapshot().trail, 0)).toContain(
    'Reading a bill, not available. 5 results from 1 lookup',
  );
  stream.push('event: delta\ndata: {"text":"Here"}\n\n');
  stream.push(frame({ phase: 'searching' }));
  expect(status()).toBe('Writing the answer');
  expect(() => stream.push('event: error\ndata: {}\n\n')).toThrow(
    'The answer stream failed',
  );
  controller.cancel();
  await pending.catch(() => undefined);
});
