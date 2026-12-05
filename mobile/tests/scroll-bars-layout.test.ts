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
#include <iomanip>
#include <iostream>
int main() {
  char operation;
  double first, second, third;
  while (std::cin >> operation >> first >> second >> third) {
    if (operation == 'h') {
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
