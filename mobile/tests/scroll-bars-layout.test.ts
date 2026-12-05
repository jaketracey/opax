import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// The UIKit setter guard and Swift offset restoration call this same header.
// Run their pure decisions on Linux without a JS copy of the implementation.
const temporary = mkdtempSync(join(tmpdir(), 'opax-scroll-bar-layout-'));
const binary = join(temporary, 'layout');
beforeAll(() => {
  const source = join(temporary, 'layout.cpp');
  writeFileSync(
    source,
    `
#include "ScrollBarLayout.hpp"
#include "ScrollBarDirection.hpp"
#include <iomanip>
#include <iostream>
int main() {
  char operation;
  double first, second, third;
  while (std::cin >> operation >> first >> second >> third) {
    if (operation == 'c') {
      // One transaction through both production headers, not independent
      // direction/offset assertions. first/second/third are raw offset and
      // the top insets before/after hiding; the last two fields are origins.
      double originBefore, originAfter;
      std::cin >> originBefore >> originAfter;
      opax::ScrollBarPosition position;
      opax::ScrollBarDirection direction;
      const double heightAfter = 700 + originBefore - originAfter;
      const auto before = position.sample(first, second, 34, 1200, 700, originBefore);
      const bool hid = direction.update(before.offset, before.range, true, false);
      position.captureRest(second, originBefore);
      const double rawAfter = opax::ScrollBarLayout::offsetPreservingContent(first, originBefore, originAfter);
      const auto after = position.sample(rawAfter, third, 0, 1200, heightAfter, originAfter);
      direction.rebase(after.offset, after.range);
      bool held = true;
      // 30 idle frames cover the fade completion and deferred rebasing.
      for (int frame = 0; frame < 30; ++frame) {
        held = direction.update(after.offset, after.range, false, false) && held;
      }
      const bool eligible = direction.canHide(after.offset, after.range);
      auto atTopDirection = direction;
      const auto top = position.sample(-second + originAfter - originBefore, third, 0, 1200, heightAfter, originAfter);
      const bool hiddenAtTop = atTopDirection.update(top.offset, top.range, false, false);
      const auto up = position.sample(rawAfter - 10, third, 0, 1200, heightAfter, originAfter);
      const bool hiddenAfterUp = direction.update(up.offset, up.range, true, false);
      const double shownRaw = opax::ScrollBarLayout::offsetPreservingContent(rawAfter - 10, originAfter, originBefore);
      position.clearRest();
      const auto shown = position.sample(shownRaw, second, 34, 1200, 700, originBefore);
      const auto newFocus = position.sample(20, 0, 0, 1200, 700, 0);
      std::cout << std::setprecision(17) << rawAfter << ' ' << before.offset << ' ' << after.offset << ' '
        << rawAfter + third << ' ' << hid << ' ' << held << ' ' << eligible << ' '
        << hiddenAfterUp << ' ' << hiddenAtTop << ' ' << shown.offset << ' ' << newFocus.offset;
    } else if (operation == 'h') {
      std::cout << opax::ScrollBarLayout::navigationBarHidden(first != 0, second != 0, third != 0);
    } else {
      std::cout << std::setprecision(17) << opax::ScrollBarLayout::offsetPreservingContent(first, second, third);
    }
    std::cout << '\\n';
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

function run(
  operation: 'h' | 'p',
  cases: readonly (readonly [number, number, number])[],
) {
  return execFileSync(binary, {
    input: cases.map((values) => `${operation} ${values.join(' ')}`).join('\n'),
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .map(Number);
}

test('repeated title/options show requests cannot undo an active collapsed screen hold', () => {
  expect(
    run(
      'h',
      Array.from({ length: 20 }, () => [0, 1, 1] as const),
    ),
  ).toEqual(Array(20).fill(1));
});
test('release on reveal/blur and a different top controller immediately return visibility to UIKit', () => {
  expect(
    run('h', [
      [0, 0, 1], // Hold cleared for reveal, focus loss or flag-off.
      [0, 1, 0], // A different route is now on top, even before JS blur arrives.
      [0, 0, 0], // An unrelated navigation controller.
      [1, 0, 0], // An explicit native hide still passes through.
      [1, 1, 0],
      [1, 0, 1],
      [1, 1, 1],
    ]),
  ).toEqual([0, 0, 0, 1, 1, 1, 1]);
});

test.each([
  ['Today', 220, 98, 24],
  ['Bills', 145.5, 82, 24],
  ['near the top', -65, 82, 24],
] as const)(
  'transparent %s at offset %s: changing the top inset from %s to %s cannot move a row',
  (_screen, offset, _oldInset, _newInset) => {
    // Both inset values deliberately stay out of the production calculation.
    const [collapsed, revealed] = run('p', [
      [offset, 0, 0],
      [offset, 0, 0],
    ]);
    expect(collapsed).toBe(offset);
    expect(revealed).toBe(offset);
  },
);
test.each([
  ['collapse below an opaque bar', 180, 82, 24],
  ['reveal below an opaque bar', 122, 24, 82],
  ['fractional viewport movement', 87.25, 73.5, 24.125],
  ['Duo side-space change (the x axis)', 40, 60, 0],
] as const)(
  '%s preserves the visible content point',
  (_name, offset, before, after) => {
    const [restored] = run('p', [[offset, before, after]]);
    const row = 300;
    expect(after + row - restored!).toBe(before + row - offset);
    const [roundTrip] = run('p', [[restored!, after, before]]);
    expect(roundTrip).toBe(offset);
  },
);
test('UIKit offset auto-adjustment is replaced by the captured visual anchor, not by the new inset', () => {
  const originalOffset = 220;
  const automaticallyAdjustedOffset = 294;
  const [target] = run('p', [[originalOffset, 0, 0]]);
  expect(target).toBe(originalOffset);
  expect(target).not.toBe(automaticallyAdjustedOffset);
});

test.each([
  ['10 pt from rest', -72, 82, 24, 0, 0, -72, 10],
  ['11 pt from rest', -71, 82, 24, 0, 0, -71, 11],
  ['review reproduction', -65, 82, 24, 0, 0, -65, 17],
  ['20 pt from rest', -62, 82, 24, 0, 0, -62, 20],
  ['fractional position', -65.5, 82, 24, 0, 0, -65.5, 16.5],
  ['farther down', 220, 98, 24, 0, 0, 220, 318],
  ['near the bottom', 480, 82, 24, 0, 0, 480, 562],
  ['viewport moves upward', -65, 82, 24, 82, 24, -123, 17],
  ['viewport moves downward', -65, 82, 24, 24, 82, -7, 17],
] as const)(
  '%s: collapse and the next idle sample retain the bars until upward travel or a true top return',
  (
    _name,
    raw,
    insetBefore,
    insetAfter,
    originBefore,
    originAfter,
    expectedRaw,
    travel,
  ) => {
    const output = execFileSync(binary, {
      input: `c ${raw} ${insetBefore} ${insetAfter} ${originBefore} ${originAfter}\n`,
      encoding: 'utf8',
    })
      .trim()
      .split(/\s+/)
      .map(Number);
    expect(output).toEqual([
      expectedRaw, // Row position is preserved through the native layout.
      travel,
      travel, // The same normalized coordinate survives the collapse.
      expectedRaw + insetAfter, // -41 in the review reproduction; this is not the resting reference.
      1,
      1,
      1, // Hides, stays hidden for 30 idle frames, passes the native eligibility guard.
      0,
      0, // A real 10 pt upward scroll or reaching the captured top reveals.
      travel - 10, // Reveal restores the visible layout and its live reference.
      20, // A new focus/scroll view no longer inherits the captured inset.
    ]);
  },
);
