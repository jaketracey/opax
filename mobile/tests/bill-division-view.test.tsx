import { act } from 'react';
import { router } from 'expo-router';
import {
  AccessibilityInfo,
  Platform,
  Text as NativeText,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import TestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { Catalogs } from '../src/api/catalogs';
import { catalogs as runtime } from '../src/api/runtime';
import {
  Heading,
  Icon,
  Screen,
  SectionHeader,
  SourceLine,
} from '../src/design/primitives';
import { sheetPayload } from '../src/navigation/sheets';
import { fromWebPath } from '../src/navigation/routes';
import * as external from '../src/navigation/external/sheets';
import * as share from '../src/navigation/share';
import * as actions from '../src/features/records/actions';
import BillDetail from '../src/features/bills/BillDetail';
import { pinned, slugs } from './pinned';
import { layoutRow } from './row-layout';

const mockParams: { key: string; section?: string; division?: string } = {
  key: 'au-federal-r7501',
  section: 'divisions',
};
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  useSegments: () => [],
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn() },
  // The bill page's bottom toolbar, and rows that link through Link.
  Stack: {
    Screen: () => null,
    Toolbar: Object.assign(() => null, {
      Button: () => null,
      Spacer: () => null,
    }),
  },
  Link: Object.assign(({ children }: { children?: unknown }) => children, {
    Trigger: ({ children }: { children?: unknown }) => children,
    Preview: () => null,
    Menu: () => null,
    MenuAction: () => null,
  }),
}));
jest.mock('../src/api/runtime', () => ({
  catalogs: {
    billFor: jest.fn(),
    billIndexRow: () => null,
    roster: jest.fn(),
    slugs: jest.fn(),
  },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));
const fixture = new Catalogs({
  get: async (path, decode) => ({
    data: decode(path === '/api/person-slugs' ? slugs : pinned(path)),
    stale: false,
    savedAt: 1000,
    asOf: null,
  }),
});
beforeEach(async () => {
  jest.clearAllMocks();
  mockParams.key = 'au-federal-r7501';
  mockParams.section = 'divisions';
  delete mockParams.division;
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  jest
    .mocked(runtime.billFor)
    .mockResolvedValue(await fixture.billFor(mockParams.key));
  jest.mocked(runtime.roster).mockResolvedValue(await fixture.roster());
  jest.mocked(runtime.slugs).mockResolvedValue(await fixture.slugs());
});
/** Text outside the speech rows, whose briefs clamp to three lines (4.2.6). */
const uncappable = (root: ReactTestInstance) =>
  root.findAllByType(NativeText).filter((text) => {
    for (let n: ReactTestInstance | null = text; n; n = n.parent)
      if (/^bill-speech-\d+$/.test(n.props?.testID ?? '')) return false;
    return true;
  });
async function render(measure = true) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<BillDetail />);
  });
  if (measure)
    act(() =>
      host(renderer.root, 'bill-divisions-layout').props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 900 } },
      }),
    );
  return renderer;
}
const host = (root: ReactTestInstance, testID: string) =>
  root.find(
    (node) => typeof node.type === 'string' && node.props.testID === testID,
  );
const button = (root: ReactTestInstance, testID: string) =>
  root.find(
    (node) =>
      node.props.testID === testID && typeof node.props.onPress === 'function',
  );
function hostParent(node: ReactTestInstance) {
  let parent = node.parent;
  while (parent && typeof parent.type !== 'string') parent = parent.parent;
  return parent!;
}
const style = (node: ReactTestInstance) =>
  StyleSheet.flatten(
    typeof node.props.style === 'function'
      ? node.props.style({ pressed: false })
      : node.props.style,
  ) ?? {};

test.each(
  [1, 2.643, 3.571].flatMap((fontScale) =>
    [277, 358].map((width) => [fontScale, width] as const),
  ),
)(
  'cached votes fill the first frame at font scale %s and %spt without onLayout',
  async (fontScale, width) => {
    jest.mocked(useWindowDimensions).mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale,
    });
    const record = await fixture.billFor(mockParams.key);
    jest.mocked(runtime.billFor).mockResolvedValue({ ...record, stale: true });
    let measured = 0;
    const measure = jest
      .spyOn(View.prototype, 'measure')
      .mockImplementation(function (this: View, callback) {
        if (
          (this.props as { testID?: string }).testID === 'bill-divisions-layout'
        ) {
          measured++;
          // Fabric supplies the committed width synchronously in a layout effect.
          callback(0, 0, width, 900, 0, 0);
        }
      });
    try {
      const r = await render(false);
      const rows = () =>
        r.root.findAll(
          (node) =>
            typeof node.type === 'string' &&
            /^bill-division-\d+-more$/.test(node.props.testID ?? ''),
        );
      expect(measured).toBe(1);
      expect(rows().length).toBeGreaterThan(0);
      for (const row of rows()) {
        expect(style(row).width).toBe(width);
        let opacity = 1;
        for (
          let parent: ReactTestInstance | null = row;
          parent;
          parent = parent.parent
        ) {
          const value = style(parent).opacity;
          if (value !== undefined)
            opacity *= typeof value === 'number' ? value : value.__getValue();
        }
        expect(opacity).toBe(1);
      }
      // Later layout events can resize the same mounted rows.
      const first = rows()[0];
      act(() =>
        host(r.root, 'bill-divisions-layout').props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width: 614, height: 900 } },
        }),
      );
      expect(rows()[0]).toBe(first);
      expect(rows().every((row) => style(row).width === 614)).toBe(true);
      expect(measured).toBe(1);
      act(() => r.unmount());
    } finally {
      measure.mockRestore();
    }
  },
);

test.each([1, 2.643, 3.571])(
  'vote triggers first mount with a constrained width at font scale %s',
  async (fontScale) => {
    jest.mocked(useWindowDimensions).mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale,
    });
    const record = await fixture.billFor(mockParams.key);
    const divisions = record.data.divisions;
    jest.mocked(runtime.billFor).mockResolvedValue({
      ...record,
      data: {
        ...record.data,
        divisions: {
          ...divisions,
          data: {
            ...divisions.data!,
            rows: Array.from({ length: 10 }, (_, index) => ({
              ...divisions.data!.rows[0]!,
              key: `first-layout-${index}`,
              stage: 'Consideration in detail',
              title: 'Consideration of amendments',
            })),
          },
        },
      },
    });
    const r = await render(false);
    const rows = () =>
      r.root.findAll(
        (node) =>
          typeof node.type === 'string' &&
          /^bill-division-\d+-more$/.test(node.props.testID ?? ''),
      );
    // A matchContents menu trigger caches its intrinsic first layout. There
    // must be no unconstrained trigger before the list reports its width.
    expect(rows()).toHaveLength(0);
    for (const width of [0, 277, 358]) {
      act(() =>
        host(r.root, 'bill-divisions-layout').props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width, height: 900 } },
        }),
      );
      if (!width) {
        expect(rows()).toHaveLength(0);
        continue;
      }
      expect(rows()).toHaveLength(5);
      for (const row of rows()) {
        expect(style(row).width).toBe(width);
        const layout = layoutRow(row, width, {});
        expect(layout.widths.reduce((sum, w) => sum + w, 0)).toBeLessThan(
          width,
        );
        expect(
          layout.runs.every((run) => run.width > 0 && run.width <= width),
        ).toBe(true);
        // Large keeps the existing row spacing, type and leading.
        if (fontScale === 1) {
          expect(style(row)).toMatchObject({ gap: 8, paddingVertical: 11 });
          const title = row.findAllByType(NativeText)[0]!;
          expect(style(title)).toMatchObject({ fontSize: 17 });
        }
      }
    }
    act(() => r.unmount());
  },
);

test.each([1, 1.786, 3.571])(
  'the In short pill shares a wrapping, centred heading row at font scale %s',
  async (fontScale) => {
    jest.mocked(useWindowDimensions).mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale,
    });
    const r = await render();
    const summary = host(r.root, 'bill-summary');
    const header = summary.find(
      (node) => node.type === SectionHeader && node.props.title === 'In short',
    );
    expect(header.props.title).toBe('In short');
    const row = header.findByType(View);
    expect(style(row)).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
    });
    expect(
      StyleSheet.flatten(header.findByType(Heading).props.style),
    ).toMatchObject({
      flexGrow: 1,
      flexShrink: 0,
      maxWidth: '100%',
    });
    const pill = host(header, 'bill-summary-label');
    expect(style(hostParent(pill))).toMatchObject({
      marginLeft: 'auto',
      maxWidth: '100%',
    });
    expect(pill.props.accessibilityRole).toBe('button');
    expect(pill.props.accessibilityLabel).toBe('Machine-written');
    expect(pill.props.accessibilityHint).toBe('Opens how this was written');
    expect(
      summary
        .findAllByType(NativeText)
        .every((text) => text.props.numberOfLines === undefined),
    ).toBe(true);
    act(() => button(header, 'bill-summary-label').props.onPress());
    const route = jest.mocked(router.push).mock.calls.at(-1)![0] as {
      params: { key: string };
    };
    expect(sheetPayload(route.params.key, 'machine')?.testID).toBe(
      'bill-summary-label',
    );
    act(() => r.unmount());
  },
);

test.each([1, 3.571])(
  'main and all eight procedural vote rows share the measured list width at font scale %s',
  async (fontScale) => {
    jest.mocked(useWindowDimensions).mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale,
    });
    const record = await fixture.billFor(mockParams.key);
    const base = record.data.divisions.data!;
    jest.mocked(runtime.billFor).mockResolvedValue({
      ...record,
      data: {
        ...record.data,
        divisions: {
          ...record.data.divisions,
          data: {
            ...base,
            rows: Array.from({ length: 10 }, (_, index) => ({
              ...base.rows[0]!,
              key: `layout-vote-${index}`,
              stage: index < 2 ? 'Third reading' : 'Limitation of debate',
              title:
                index === 2 ? 'Closure' : 'Motion to suspend standing orders',
              // The time-limit motion itself; a passage or amendment taken
              // under the limit would be substantive.
              ...(index < 2
                ? null
                : {
                    question:
                      'The question is that the motion as moved by the minister be agreed to.',
                  }),
            })),
          },
        },
      },
    });
    const r = await render();
    const procedural = host(r.root, 'bill-divisions-procedural');
    expect(procedural.props.accessibilityLabel).toBe('Procedural votes (8)');
    act(() => button(r.root, 'bill-divisions-procedural').props.onPress());
    for (const width of [358, 614]) {
      act(() =>
        host(r.root, 'bill-divisions-layout').props.onLayout({
          nativeEvent: { layout: { x: 0, y: 0, width, height: 900 } },
        }),
      );
      const section = host(r.root, 'bill-divisions');
      const rows = section.findAll(
        (node) =>
          typeof node.type === 'string' &&
          /^bill-division-\d+-more$/.test(node.props.testID ?? ''),
      );
      expect(rows).toHaveLength(10);
      for (const row of rows) {
        expect(style(row)).toMatchObject({
          width,
          flexDirection: 'row',
          alignItems: 'center',
        });
        // The row and every group around it start at the section's leading edge.
        for (
          let parent: ReactTestInstance | null = row;
          parent && parent !== section;
          parent = parent.parent
        ) {
          if (typeof parent.type !== 'string') continue;
          const layout = style(parent);
          for (const prop of [
            'marginLeft',
            'marginHorizontal',
            'paddingLeft',
            'paddingHorizontal',
          ] as const)
            expect(layout[prop] ?? 0).toBe(0);
        }
        const chevron = row.findAllByType(Icon).at(-1)!;
        expect(chevron.props).toMatchObject({
          name: 'chevron.down',
          size: 13,
          maxScale: 1.5,
        });
      }
      expect(style(procedural)).toMatchObject({
        flexDirection: 'row',
        gap: style(rows[0]!).gap,
      });
      expect(procedural.findAllByType(Icon).at(-1)!.props.size).toBe(13);
    }
    expect(host(r.root, 'bill-division-2-question')).toBeDefined();
    act(() => button(r.root, 'bill-division-2-more').props.onPress());
    expect(
      host(r.root, 'bill-division-2-more').props.accessibilityState,
    ).toEqual({ expanded: true });
    expect(
      host(r.root, 'bill-division-2-more').findAllByType(Icon).at(-1)!.props
        .name,
    ).toBe('chevron.up');
    act(() => r.unmount());
  },
);
test('a link to a second 10–71 decision opens that vote, not the first', async () => {
  mockParams.key = 'au-federal-r7434';
  delete mockParams.section;
  mockParams.division = 'federal-representatives-10335';
  jest
    .mocked(runtime.billFor)
    .mockResolvedValue(await fixture.billFor(mockParams.key));
  const r = await render();
  try {
    expect(
      host(r.root, 'bill-division-federal-representatives-10335-expanded'),
    ).toBeDefined();
    expect(
      r.root.findAllByProps({
        testID: 'bill-division-federal-representatives-10334-expanded',
      }),
    ).toHaveLength(0);
  } finally {
    act(() => r.unmount());
  }
});

test('a linked amendment reads in full before its party split, even at AX5', async () => {
  jest.mocked(useWindowDimensions).mockReturnValue({
    width: 320,
    height: 568,
    scale: 2,
    fontScale: 3.571,
  });
  delete mockParams.section;
  mockParams.division = 'federal-representatives-10620';
  const r = await render();
  const vote = r.root.find(
    (node) =>
      typeof node.type === 'string' &&
      /^bill-division-\d+-more$/.test(node.props.testID ?? '') &&
      node.props.accessibilityState.expanded,
  );
  const id = vote.props.testID.replace(/-more$/, '');
  const parts = host(r.root, id).findAll(
    (node) =>
      typeof node.type === 'string' &&
      [`${id}-question`, `${id}-parties`].includes(node.props.testID),
  );
  expect(parts.map((node) => node.props.testID)).toEqual([
    `${id}-question`,
    `${id}-parties`,
  ]);
  const lines = parts[0]!.findAllByType(NativeText);
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.every((node) => node.props.numberOfLines === undefined)).toBe(
    true,
  );
  const words = (node: ReactTestInstance): string[] =>
    node.children.flatMap((child) =>
      typeof child === 'string' ? [child] : words(child),
    );
  const text = words(parts[0]!).join('');
  expect(text).toContain('Kate Chaney');
  expect(text.length).toBeGreaterThan(1800);
  act(() => r.unmount());
});

test.each(['recorded', 'missing', 'collapsed', 'reopened', 'visible'])(
  'expanding a question focuses the first spoken party line only after a jump (%s)',
  async (scenario) => {
    delete mockParams.section;
    jest.mocked(useWindowDimensions).mockReturnValue({
      width: 320,
      height: 568,
      scale: 2,
      fontScale: 3.571,
    });
    const record = await fixture.billFor(mockParams.key);
    const divisions = record.data.divisions;
    const data = divisions.data!;
    const row = data.rows[0]!;
    const rows = [
      {
        ...row,
        question: 'That the amendment on sheet 3005 be agreed to.',
        splits: { ...row.splits, recorded: scenario !== 'missing' },
      },
    ];
    jest.mocked(runtime.billFor).mockResolvedValue({
      ...record,
      data: {
        ...record.data,
        divisions: { ...divisions, data: { ...data, rows } },
      },
    });
    jest.useFakeTimers();
    const measure = jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation((done) =>
        done(0, scenario === 'visible' ? 200 : 1200, 320, 40),
      );
    const scrollTo = jest
      .spyOn(ScrollView.prototype, 'scrollTo')
      .mockImplementation(() => {});
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {});
    let r!: TestRenderer.ReactTestRenderer;
    try {
      r = await render();
      const toggle = () =>
        button(r.root, 'bill-division-0-more').props.onPress();
      act(toggle);
      const line =
        scenario === 'missing'
          ? host(r.root, 'bill-division-0-parties-none')
          : host(r.root, 'bill-division-0-parties')
              .findAllByType(NativeText)
              .find((node) => node.props.accessibilityRole === 'header')!;
      const nativeLine = { testID: 'native-party-line' };
      const layout = () =>
        line.props.onLayout({
          currentTarget: nativeLine,
          nativeEvent: { layout: { x: 0, y: 0, width: 280, height: 45 } },
        });
      if (scenario !== 'missing') act(layout);
      if (scenario === 'reopened') {
        // During the closing animation the first line is still mounted.
        act(() =>
          hostParent(host(r.root, 'bill-division-0-breakdown')).props.onLayout({
            nativeEvent: { layout: { height: 250 } },
          }),
        );
        act(toggle);
        act(toggle);
      }
      act(() => jest.advanceTimersByTime(50));
      expect(focus).not.toHaveBeenCalled();
      if (scenario === 'visible') {
        expect(scrollTo).not.toHaveBeenCalled();
      } else {
        const destination = scrollTo.mock.calls.at(-1)?.[0] as { y: number };
        expect(destination.y).toBeGreaterThan(0);
        if (scenario === 'collapsed') act(toggle);
        if (scenario === 'missing') {
          // A clamped scroll may never emit the requested offset.
          act(() => jest.advanceTimersByTime(500));
          expect(focus).not.toHaveBeenCalled();
          act(layout);
        } else {
          act(() => r.root.findByType(Screen).props.onScroll(destination.y));
        }
      }
      if (scenario === 'recorded') {
        const link = host(r.root, 'bill-division-0-parties').findAll(
          (node) =>
            typeof node.type === 'string' &&
            node.props.accessibilityRole === 'link',
        )[0]!;
        act(() => button(r.root, link.props.testID).props.onPress());
        expect(router.push).toHaveBeenCalled();
      }
      const jumped = scenario !== 'collapsed' && scenario !== 'visible';
      if (jumped) expect(focus).toHaveBeenCalledWith(nativeLine, 'focus');
      act(() => jest.advanceTimersByTime(500));
      expect(focus).toHaveBeenCalledTimes(jumped ? 1 : 0);
    } finally {
      act(() => r?.unmount());
      measure.mockRestore();
      scrollTo.mockRestore();
      focus.mockRestore();
      jest.useRealTimers();
    }
  },
);

test.each(['', 'No text recorded.', 'Long debate text truncated'])(
  'an absent motion (%s) omits its question heading and text',
  async (question) => {
    const record = await fixture.billFor(mockParams.key);
    const base = record.data.divisions.data!;
    jest.mocked(runtime.billFor).mockResolvedValue({
      ...record,
      data: {
        ...record.data,
        divisions: {
          ...record.data.divisions,
          data: { ...base, rows: [{ ...base.rows[0]!, question }] },
        },
      },
    });
    const r = await render();
    const row = host(r.root, 'bill-division-0');
    expect(
      row.findAllByProps({ testID: 'bill-division-0-question' }),
    ).toHaveLength(0);
    expect(row.findAllByProps({ title: 'The question' })).toHaveLength(0);
    act(() => r.unmount());
  },
);

test.each(['ios', 'android'] as const)(
  '%s shows the vote source beside a limited or missing question even with party votes folded',
  async (os) => {
    const original = Platform.OS;
    Platform.OS = os;
    const open = jest.spyOn(external, 'openSource').mockResolvedValue();
    try {
      const record = await fixture.billFor(mockParams.key);
      const base = record.data.divisions.data!;
      const url =
        'https://theyvoteforyou.org.au/divisions/representatives/2024-03-26/13';
      // The stage prefix is stripped on display. The emoji is one code point.
      const capped = 'Second reading - 🏠 '.padEnd(2001, 'x');
      for (const [question, source, note] of [
        [capped, url, '2,000'],
        ['', url, 'no question'],
        [capped.slice(0, -1), url, null],
        [capped + 'x', url, null],
        [capped, url.replace('theyvoteforyou.org.au', 'example.org'), null],
      ] as const) {
        jest.mocked(runtime.billFor).mockResolvedValue({
          ...record,
          data: {
            ...record.data,
            divisions: {
              ...record.data.divisions,
              data: {
                ...base,
                rows: [
                  {
                    ...base.rows[0]!,
                    question,
                    stage: 'Second reading',
                    url: source,
                  },
                ],
              },
            },
          },
        });
        const r = await render();
        try {
          const row = host(r.root, 'bill-division-0');
          expect(
            row.findAllByProps({ testID: 'bill-division-0-breakdown' }),
          ).toHaveLength(0);
          const id = 'bill-division-0-question-source';
          if (!note) {
            expect(row.findAllByProps({ testID: id })).toHaveLength(0);
            continue;
          }
          expect(
            host(row, 'bill-division-0-question-note').props.children,
          ).toContain(note);
          const link = host(row, id);
          expect(link.props.accessibilityRole).toBe('link');
          open.mockClear();
          act(() => button(row, id).props.onPress());
          expect(open).toHaveBeenCalledWith(url, 'They Vote For You');
        } finally {
          act(() => r.unmount());
        }
      }
    } finally {
      open.mockRestore();
      Platform.OS = original;
    }
  },
);

test('ordinary bill routes retain the title, summary, dates and divisions', async () => {
  delete mockParams.section;
  const r = await render();
  expect(r.root.findAllByType(Heading)[0]!.props.children).not.toBe(
    'Bill divisions',
  );
  for (const id of ['bill-summary', 'bill-key-dates', 'bill-divisions'])
    expect(r.root.findAll((n) => n.props.testID === id).length).toBeGreaterThan(
      0,
    );
  act(() => r.unmount());
});
test('focused divisions remain uncapped at AX5', async () => {
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 3.571 });
  const r = await render();
  for (const text of uncappable(r.root)) {
    expect(text.props.numberOfLines).toBeUndefined();
    expect(text.props.maxFontSizeMultiplier).toBe(0);
  }
  act(() => r.unmount());
});
test('the whole bill page at AX5: uncapped text, the tracker read summary first, no ⋯ beside Follow', async () => {
  delete mockParams.section;
  mockParams.key = 'au-federal-r7534';
  jest
    .mocked(runtime.billFor)
    .mockResolvedValue(await fixture.billFor(mockParams.key));
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 3.571 });
  const r = await render();
  for (const text of uncappable(r.root)) {
    expect(text.props.numberOfLines).toBeUndefined();
    expect(text.props.maxFontSizeMultiplier).toBe(0);
  }
  // The tracker replaces the ruler: its summary first, then one button a
  // step, each saying its state and full date.
  const tracker = r.root.find(
    (n) => typeof n.type === 'string' && n.props.testID === 'bill-tracker',
  );
  const buttons = tracker.findAll(
    (n) => typeof n.type === 'string' && n.props.accessibilityRole === 'button',
  );
  expect(buttons.map((n) => n.props.accessibilityLabel)).toEqual([
    'Introduced in the House, done, 17 August 2026',
    'Second reading, done, 18 August 2026',
    'Consideration in detail, none recorded',
    'Passed the House, done, 18 August 2026',
    'The Senate, done, 19 August 2026',
    'Royal Assent, done, 26 August 2026',
  ]);
  expect(
    r.root.findAll(
      (n) =>
        typeof n.type === 'string' && n.props.testID === 'bill-dates-ruler',
    ),
  ).toHaveLength(0);
  // Bill text is a row; Ask and Share are in the bottom toolbar and the
  // menus in the bar, so the content holds no ⋯ beside Follow.
  expect(
    r.root.findAll(
      (n) => typeof n.type === 'string' && n.props.testID === 'bill-read-text',
    ),
  ).toHaveLength(1);
  expect(
    r.root.findAll(
      (n) => typeof n.type === 'string' && n.props.testID === 'bill-more',
    ),
  ).toHaveLength(0);
  act(() => r.unmount());
  mockParams.key = 'au-federal-r7501';
});

test('?section=divisions opens the whole bill, its votes dated and sourced', async () => {
  const r = await render();
  // No intermediate "Bill divisions" view: the bill itself, scrolled to its votes.
  const heading = r.root.findAllByType(Heading)[0]!;
  expect(heading.props.level).toBe(1);
  expect(heading.props.children).not.toBe('Bill divisions');
  const row = (await fixture.billFor(mockParams.key)).data.divisions.data!
    .rows[0]!;
  const vote = r.root.find(
    (n) =>
      typeof n.type === 'string' &&
      /^bill-division-\d+-more$/.test(n.props.testID ?? '') &&
      n.props.accessibilityLabel.includes(`${row.ayes} ayes, ${row.noes} noes`),
  );
  expect(vote.props.accessibilityState).toEqual({ expanded: false });
  // One source line for the block; its sheet lists every vote's original.
  const line = r.root.find(
    (n) => n.type === SourceLine && n.props.testID === 'bill-divisions-source',
  );
  expect(line.props.originals).toContainEqual(
    expect.objectContaining({ label: 'They Vote For You', url: row.url }),
  );
  expect(line.props.licence).toBe('ODbL');
  act(() => r.unmount());
});

test.each(['ios', 'android'] as const)(
  '%s copies and shares the exact vote, not the bill landing page',
  async (os) => {
    const original = Platform.OS;
    Platform.OS = os;
    const copy = jest.spyOn(actions, 'copyText').mockResolvedValue(true);
    const send = jest.spyOn(share, 'shareRecord').mockResolvedValue();
    jest
      .mocked(useWindowDimensions)
      .mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 3.571 });
    delete mockParams.section;
    mockParams.division = 'federal-representatives-10620';
    let view: TestRenderer.ReactTestRenderer | undefined;
    try {
      view = await render();
      const vote = view.root.find(
        (node) =>
          typeof node.type === 'string' &&
          /^bill-division-\d+-more$/.test(node.props.testID ?? '') &&
          node.props.accessibilityState.expanded,
      );
      const press = (actionName: string) =>
        act(async () =>
          vote.props.onAccessibilityAction({ nativeEvent: { actionName } }),
        );
      await press('Copy link');
      await press('Share');
      const slug = 'division-federal-representatives-10620';
      const path = '/doc/' + slug;
      expect(new URL(copy.mock.calls[0]![0]).pathname).toBe(path);
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ path }));
      expect(fromWebPath(path)).toEqual({
        pathname: '/doc/[slug]',
        params: { slug },
      });
    } finally {
      if (view) act(() => view!.unmount());
      send.mockRestore();
      copy.mockRestore();
      Platform.OS = original;
    }
  },
);
