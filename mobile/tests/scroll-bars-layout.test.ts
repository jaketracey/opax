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
  opax::ScrollBarDirection tableDirection;
  bool tableHidden = false;
  while (std::cin >> operation >> first >> second >> third) {
    if (operation == 't') {
      // A single geometry/state runs through the ENTIRE table in one process.
      // first/second/third: commanded raw offset, content height, user-driven.
      double blocked, nativeInset, height, origin, tabReset;
      int frames;
      std::cin >> blocked >> nativeInset >> height >> origin >> tabReset >> frames;
      double raw = first;
      const auto sample = [&]() {
        return opax::ScrollBarLayout::sample(raw, nativeInset + (tableHidden ? 0 : 58),
          tableHidden ? 0 : 34, second, height, origin);
      };
      const auto before = sample();
      const double pointBefore = origin + 300 - raw;
      for (int frame = 0; frame < frames; ++frame) {
        const auto current = sample();
        if (tabReset != 0 && frame == 0) tableDirection.reset(current.offset, current.range, current.minimum);
        const double space = opax::ScrollBarLayout::removableTopSpace(0, nativeInset + (tableHidden ? 0 : 58), 0, nativeInset);
        const bool allowed = opax::ScrollBarLayout::canCollapse(current.offset, current.range, space);
        const bool fits = !tableDirection.contentOverflows(second, height);
        bool next = tableDirection.update(current.offset, current.range, frame == 0 && third != 0,
          blocked != 0 || fits, current.minimum, allowed);
        next = next && allowed && !fits && blocked == 0 && tableDirection.canHide(current.offset, current.range);
        if (next != tableHidden) {
          // Native visibility changes the inset (82 <-> 24), not the raw
          // offset or viewport origin on these transparent-bar screens.
          raw = opax::ScrollBarLayout::offsetPreservingContent(raw, origin, origin);
          tableHidden = next;
          const auto after = sample();
          if (tableHidden) tableDirection.rebase(after.offset, after.range, after.minimum);
          else tableDirection.reset(after.offset, after.range, after.minimum);
        }
      }
      const auto after = sample();
      std::cout << std::setprecision(17) << tableHidden << ' ' << tableDirection.hidden << ' '
        << before.offset << ' ' << after.offset << ' ' << raw << ' '
        << (origin + 300 - raw - pointBefore);
    } else if (operation == 's') {
      double systemTop;
      std::cin >> systemTop;
      std::cout << opax::ScrollBarLayout::removableTopSpace(first, second, third, systemTop);
    } else if (operation == 'c') {
      std::cout << opax::ScrollBarLayout::canCollapse(first, second, third);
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
  operation: 'h' | 'p' | 'c',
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

type StateCase = {
  name: string;
  raw: number;
  hidden: boolean;
  driven?: boolean;
  blocked?: boolean;
  content?: number;
  inset?: number;
  height?: number;
  tab?: boolean;
  frames?: number;
};

// One geometry through every path, with re-hides between the reveal cases.
// "inset" is the native top inset with collapsed bars; shown chrome adds 58.
const stateTable: StateCase[] = [
  { name: 'rest', raw: -82, hidden: false },
  {
    name: '17 pt from rest, then 30 idle frames: defer collapse',
    raw: -65,
    driven: true,
    frames: 30,
    hidden: false,
  },
  {
    name: 'past the removable bar space, then idle: hide',
    raw: -10,
    driven: true,
    frames: 30,
    hidden: true,
  },
  {
    name: '10 pt upward scroll reveals before the native top',
    raw: -20,
    driven: true,
    hidden: false,
  },
  { name: 'hide before status-bar tap', raw: -10, driven: true, hidden: true },
  {
    name: 'status-bar tap to native -24, then idle: reveal',
    raw: -24,
    frames: 30,
    hidden: false,
  },
  { name: 'hide before tab reselect', raw: -10, driven: true, hidden: true },
  {
    name: 'tab reselect to native -24, then idle: reveal',
    raw: -24,
    tab: true,
    frames: 30,
    hidden: false,
  },
  { name: 'hide before drag to top', raw: -10, driven: true, hidden: true },
  {
    name: 'drag back to native -24: reveal',
    raw: -24,
    driven: true,
    hidden: false,
  },
  { name: 'hide before pull-to-refresh', raw: -10, driven: true, hidden: true },
  {
    name: 'pull-to-refresh above native top: reveal',
    raw: -40,
    driven: true,
    frames: 30,
    hidden: false,
  },
  {
    name: 'hide before content-size shrink',
    raw: 0,
    driven: true,
    hidden: true,
  },
  {
    name: 'content shrinks below viewport while hidden: reveal',
    raw: 0,
    content: 500,
    frames: 30,
    hidden: false,
  },
  {
    name: 'content restored without user scrolling: remain visible',
    raw: 0,
    hidden: false,
  },
  { name: 'hide before inset changes', raw: 20, driven: true, hidden: true },
  {
    name: 'inset grows during a drag with stationary content: stay hidden',
    raw: 20,
    inset: 40,
    driven: true,
    hidden: true,
  },
  {
    name: 'large-title inset shrinks during a drag: stay hidden',
    raw: 20,
    inset: 24,
    driven: true,
    hidden: true,
  },
  {
    name: 'programmatic scroll below native top: stay hidden',
    raw: -10,
    hidden: true,
  },
  {
    name: 'inset change places content at the CURRENT native top: reveal',
    raw: -10,
    inset: 10,
    hidden: false,
  },
  { name: 'hide before keyboard', raw: 0, driven: true, hidden: true },
  {
    name: 'keyboard changes geometry while hidden: reveal',
    raw: 0,
    blocked: true,
    height: 400,
    frames: 30,
    hidden: false,
  },
  {
    name: 'keyboard dismissed but field retains focus: stay visible',
    raw: 0,
    blocked: true,
    hidden: false,
  },
  { name: 'focus ends without scrolling: stay visible', raw: 0, hidden: false },
  {
    name: 'fresh downward travel after focus: hide',
    raw: 10,
    driven: true,
    hidden: true,
  },
  {
    name: 'status-bar top still reveals after all geometry changes',
    raw: -24,
    frames: 30,
    hidden: false,
  },
];
let tableOutput: number[][];
beforeAll(() => {
  const input = stateTable
    .map(
      (row) =>
        `t ${row.raw} ${row.content ?? 1200} ${Number(row.driven ?? false)} ${Number(row.blocked ?? false)} ${row.inset ?? 24} ${row.height ?? 700} 0 ${Number(row.tab ?? false)} ${row.frames ?? 1}`,
    )
    .join('\n');
  tableOutput = execFileSync(binary, { input, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number));
});
test.each(stateTable.map((row, index) => [row.name, row, index] as const))(
  '%s',
  (_name, row, index) => {
    const wasHidden = stateTable[index - 1]?.hidden ?? false;
    const nativeInset = row.inset ?? 24;
    expect(tableOutput[index]).toEqual([
      Number(row.hidden),
      Number(row.hidden), // Native visibility and the direction rule agree.
      row.raw + nativeInset + (wasHidden ? 0 : 58), // CURRENT native top before the transition.
      row.raw + nativeInset + (row.hidden ? 0 : 58), // CURRENT native top after the transition.
      row.raw, // Chrome does not settle, clamp or otherwise move the commanded offset.
      0, // No extra visible-content movement from changing chrome.
    ]);
  },
);

test('eligibility waits until preserved content is below the prospective native top', () => {
  expect(
    run('c', [
      [17, 616, 58],
      [58, 616, 58],
      [59, 616, 58],
      [60, 616, 58],
      [68, 616, 58],
    ]),
  ).toEqual([0, 0, 0, 1, 1]);
});

test.each([
  ['transparent phone / Duo title band', 0, 82, 0, 24, 58],
  ['opaque screen below its bar', 82, 0, 0, 24, 58],
  ['top-aligned iPad tabs and navigation', 0, 120, 0, 24, 96],
  ['navigation inside a presented sheet', 100, 44, 100, 24, 44],
  ['already collapsed', 0, 24, 0, 24, 0],
] as const)(
  '%s measures removable chrome in the same coordinate system',
  (_name, origin, inset, container, system, expected) => {
    const output = execFileSync(binary, {
      input: `s ${origin} ${inset} ${container} ${system}\n`,
      encoding: 'utf8',
    });
    expect(Number(output.trim())).toBe(expected);
  },
);
