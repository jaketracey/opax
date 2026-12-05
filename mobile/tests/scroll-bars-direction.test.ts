import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Execute the production native rules even when the iOS build host is offline.
// c++ is provided by Xcode on the Mac and build-essential on the desktop.
const temporary = mkdtempSync(join(tmpdir(), 'opax-scroll-bars-'));
const binary = join(temporary, 'direction');
beforeAll(() => {
  const source = join(temporary, 'direction.cpp');
  writeFileSync(
    source,
    `
#include "ScrollBarDirection.hpp"
#include <iostream>
#include <sstream>
#include <string>
int main() {
  opax::ScrollBarDirection state;
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream input(line);
    char operation;
    double offset, range, minimum = 0;
    bool driven, allowed = true;
    int overrides;
    if (!(input >> operation >> offset >> range >> driven >> overrides)) continue;
    input >> minimum >> allowed;
    if (operation == 'r') state.reset(offset, range, minimum);
    else if (operation == 'b') state.rebase(offset, range, minimum);
    else if (operation == 'c') {
      // offset/range carry content/viewport heights for this geometry case.
      // 200 pt of native bar insets still produce a positive scroll range.
      state.reset();
      state.update(30, offset + 200 - range, true,
        !opax::ScrollBarDirection::contentOverflows(offset, range));
    }
    else state.update(offset, range, driven, opax::ScrollBarDirection::keepVisible(
      overrides & 1, overrides & 2, overrides & 4, overrides & 8, overrides & 16), minimum, allowed);
    std::cout << state.hidden << '\\n';
  }
}
`,
  );
  execFileSync(
    process.env.CXX ?? 'c++',
    [
      '-std=c++17',
      '-Wall',
      '-Wextra',
      '-Werror',
      '-I',
      resolve(__dirname, '../modules/opax-root-bar/ios'),
      source,
      '-o',
      binary,
    ],
    { timeout: 30_000 },
  );
});
afterAll(() => rmSync(temporary, { recursive: true, force: true }));

type Step =
  | [
      offset: number,
      range?: number,
      driven?: boolean,
      blocked?: boolean | number,
      minimum?: number,
      collapseAllowed?: boolean,
    ]
  | ['reset' | 'rebase', offset: number, range?: number, minimum?: number];
function run(steps: Step[]) {
  const input = steps
    .map((step) => {
      if (typeof step[0] === 'string') {
        const [operation, offset, range = 1000, minimum = 0] = step;
        return `${operation === 'reset' ? 'r' : 'b'} ${offset} ${range} 0 0 ${minimum} 1`;
      }
      const [
        offset,
        range = 1000,
        driven = true,
        blocked = false,
        minimum = 0,
        allowed = true,
      ] = step;
      return `u ${offset} ${range} ${Number(driven)} ${typeof blocked === 'number' ? blocked : blocked ? 31 : 0} ${minimum} ${Number(allowed)}`;
    })
    .join('\n');
  return execFileSync(binary, { input, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((value) => value === '1');
}

test('10 pt of downward travel after leaving the top hides; jitter below it does not', () => {
  expect(run([[0], [1], [5], [9], [10], [11]])).toEqual([
    false,
    false,
    false,
    false,
    false,
    true,
  ]);
});
test('a deliberate 10 pt reversal reveals immediately, including during deceleration', () => {
  expect(run([[30], [29], [25], [21], [20]])).toEqual([
    true,
    true,
    true,
    true,
    false,
  ]);
});
test('reversals discard previous travel; tiny oscillations cannot accumulate', () => {
  expect(run([[30], [26], [29], [24], [28], [23], [27]])).toEqual(
    Array(7).fill(true),
  );
  expect(run([[30], [20], [24], [21], [29], [31]])).toEqual([
    true,
    false,
    false,
    false,
    false,
    true,
  ]);
});
test('top-of-list and pull-to-refresh overscroll always reveal', () => {
  expect(run([[80], [1], [-60], [0], [9], [10]])).toEqual([
    true,
    false,
    false,
    false,
    false,
    true,
  ]);
});
test.each([-200, 0, 9, 10])(
  'short content (range %s) stays visible',
  (range) => {
    expect(run([[40], [200, range], [220, range]])).toEqual([
      true,
      false,
      false,
    ]);
  },
);
test('short content loaded in place of a long list restores the bars', () => {
  expect(run([[100], [100, 0]])).toEqual([true, false]);
});
test('native bar insets cannot make content that fits the viewport hide the bars', () => {
  const output = execFileSync(binary, {
    input: [600, 700, 710, 711, 800]
      .map((height) => `c ${height} 700 1 0`)
      .join('\n'),
    encoding: 'utf8',
  });
  expect(output.trim().split('\n')).toEqual(['0', '0', '0', '1', '1']);
});
test('bottom rubber banding cannot create an upward direction', () => {
  expect(
    run([
      [99, 100],
      [130, 100],
      [100, 100],
      [91, 100],
      [90, 100],
    ]),
  ).toEqual([true, true, true, true, false]);
});
test('a collapse finishing in bottom overscroll clamps the rebased baseline before the unchanged sample', () => {
  expect(
    run([
      [130, 100],
      ['rebase', 130, 100],
      [130, 100],
      [100, 100],
      [91, 100],
      [90, 100],
    ]),
  ).toEqual([true, true, true, true, true, false]);
});
test('shrinking the valid range during layout cannot manufacture upward travel', () => {
  expect(
    run([
      [500],
      ['rebase', 500, 120],
      [500, 120],
      [120, 120],
      [111, 120],
      [110, 120],
    ]),
  ).toEqual([true, true, true, true, true, false]);
});
test('a range shrink arriving before the deferred rebase also cannot manufacture upward travel', () => {
  expect(run([[500], [500, 120], [120, 120], [111, 120], [110, 120]])).toEqual([
    true,
    true,
    true,
    true,
    false,
  ]);
});
test('rebase also clamps top overscroll, so bouncing back to rest is not downward travel', () => {
  expect(
    run([
      ['rebase', -80, 100],
      [0, 100],
      [1, 100],
      [10, 100],
      [11, 100],
    ]),
  ).toEqual([false, false, false, false, true]);
});
test('an overscrolled focus reset uses the current range before fresh travel', () => {
  expect(
    run([[500], ['reset', 500, 100], [500, 100], [100, 100], [90, 100]]),
  ).toEqual([true, false, false, false, false]);
});
test('focus/navigation/tab resets at a retained offset; new downward travel is required', () => {
  expect(run([[200], ['reset', 200], [205], [209], [210]])).toEqual([
    true,
    false,
    false,
    false,
    true,
  ]);
});
test('scroll-to-top taps reveal even for programmatic offsets', () => {
  expect(run([[200], [100, 1000, false], [0, 1000, false]])).toEqual([
    true,
    true,
    false,
  ]);
});
test('programmatic scrolling and inset rebases do not count as travel', () => {
  expect(
    run([[200, 1000, false], [205], ['rebase', 400], [405], [409], [410]]),
  ).toEqual([false, false, false, false, false, true]);
});
test('an unsafe near-top candidate cannot latch hidden for a later programmatic scroll', () => {
  expect(
    run([
      [17, 616, true, false, -82, false],
      [17, 616, false, false, -82, false],
      [82, 616, false, false, -82, true],
      [92, 616, true, false, -82, true],
    ]),
  ).toEqual([false, false, false, true]);
});
test('downward intent waits for collapse eligibility without moving the top reference', () => {
  expect(
    run([
      [17, 616, true, false, -82, false],
      [30, 616, true, false, -82, false],
      [60, 616, true, false, -82, true],
    ]),
  ).toEqual([false, false, true]);
});
test('inset-only movement cannot count as upward travel during a drag', () => {
  expect(
    run([
      [224, 724, true, false, -24],
      [210, 710, true, false, -10],
      [200, 710, true, false, -10],
    ]),
  ).toEqual([true, true, false]);
});
test('viewport translation with a preserved row is not scroll travel', () => {
  expect(
    run([
      [200, 1000, true, false, -82],
      [142, 942, true, false, -24],
      [132, 942, true, false, -24],
    ]),
  ).toEqual([true, true, false]);
});
test('every non-user return to the CURRENT native top reveals', () => {
  expect(
    run([
      [224, 724, true, false, -24],
      [0, 724, false, false, -24],
      [100, 740, true, false, -40],
      [0, 740, false, false, -40],
    ]),
  ).toEqual([true, false, true, false]);
});
test.each([
  ['VoiceOver', 1],
  ['Switch Control', 2],
  ['Full Keyboard Access / hardware keyboard', 4],
  ['text focus', 8],
  ['software keyboard', 16],
] as const)(
  '%s forces visible and resets direction, including if enabled while hidden',
  (_name, override) => {
    expect(
      run([
        [100],
        [110, 1000, true, override],
        [300, 1000, true, override],
        [305],
        [310],
      ]),
    ).toEqual([true, false, false, false, true]);
  },
);
