import { act } from 'react';
import { Dimensions, PanResponder, StyleSheet, View } from 'react-native';
import {
  fireEvent,
  render as renderScreen,
} from '@testing-library/react-native';
import TestRenderer from 'react-test-renderer';

import { dispatchKeyCommand, keyCommandSpecs } from '../src/design/keyboard';
import {
  SplitLayout,
  usePaneBar,
  useSplitCursor,
  useSplitPane,
} from '../src/design/split';
import { LinkRow } from '../src/design/rows';
import { selectedWash, splitRowStyles } from '../src/design/selection';
import { dark } from '../src/design/palette';
import { colors } from '../src/design/tokens';
import {
  decodeEntry,
  encodeEntry,
  entryForRoute,
  entryForWebPath,
  entryLabel,
  sharePath,
} from '../src/features/split/entry';
import {
  billRoute,
  billTextRoute,
  docRoute,
  electorateRoute,
  partyRoute,
  personRoute,
} from '../src/navigation/routes';

// Lane 2 (Search, Ask, directories on iPad): the record pane's entries, the
// split list's Return and cursor keys, and the rows' selected state. The
// test sets the region `useLayout()` reports; useFocusEffect runs on mount.
const mockLayout = { regular: true, width: 1180 };
jest.mock('../src/design/adaptive', () => {
  const actual = jest.requireActual('../src/design/adaptive');
  return {
    ...actual,
    useLayout: () => ({
      rule: 'pad',
      size: mockLayout.regular ? 'regular' : 'compact',
      regular: mockLayout.regular,
      wide: mockLayout.width >= 1100,
      split: mockLayout.regular && mockLayout.width >= 700,
      width: mockLayout.width,
      height: 800,
      window: { width: mockLayout.width, height: 800 },
      landscape: true,
    }),
  };
});
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  router: { push: jest.fn(), navigate: jest.fn(), setParams: jest.fn() },
  useFocusEffect: (effect: () => void | (() => void)) => {
    jest.requireActual('react').useEffect(effect, []);
  },
}));

const mounted: TestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  act(() => mounted.splice(0).forEach((tree) => tree.unmount()));
});

describe('record pane entries', () => {
  test('the open parameter round-trips, keys may hold colons', () => {
    const entry = { kind: 'party', key: 'Labor: NSW' } as const;
    expect(encodeEntry(entry)).toBe('party:Labor: NSW');
    expect(decodeEntry('party:Labor: NSW')).toEqual(entry);
    expect(decodeEntry('person-name:Sarah Witty')).toEqual({
      kind: 'person-name',
      key: 'Sarah Witty',
    });
  });
  test('an unknown kind, a missing key or no parameter opens nothing', () => {
    expect(decodeEntry(undefined)).toBeNull();
    expect(decodeEntry('')).toBeNull();
    expect(decodeEntry('report:climate')).toBeNull();
    expect(decodeEntry('person:')).toBeNull();
    expect(decodeEntry(':x')).toBeNull();
  });
  test('native record routes become pane entries; dated or sectioned ones keep their route', () => {
    expect(entryForRoute(personRoute('mary-aldred'))).toEqual({
      kind: 'person',
      key: 'mary-aldred',
    });
    expect(entryForRoute(partyRoute('Australian Labor Party'))).toEqual({
      kind: 'party',
      key: 'Australian Labor Party',
    });
    expect(entryForRoute(electorateRoute('el_1'), 'Grayndler')).toEqual({
      kind: 'electorate',
      key: 'el_1',
      title: 'Grayndler',
    });
    expect(entryForRoute(billRoute('au-federal-r7534'))?.kind).toBe('bill');
    expect(entryForRoute(billTextRoute('au-federal-r7534'))?.kind).toBe('text');
    expect(entryForRoute(docRoute('hansard-1'))?.kind).toBe('doc');
    expect(entryForRoute(electorateRoute('el_1', '2022-05-21'))).toBeNull();
    expect(
      entryForRoute(billRoute('au-federal-r7534', 'divisions')),
    ).toBeNull();
    expect(entryForRoute(billTextRoute('au-federal-r7534', 'v2'))).toBeNull();
    expect(entryForRoute({ pathname: '/reports' })).toBeNull();
  });
  test('answer sources on the site map to the record they name', () => {
    expect(entryForWebPath('/bill/au-federal-r7534', 'A bill')).toEqual({
      kind: 'bill',
      key: 'au-federal-r7534',
      title: 'A bill',
    });
    expect(entryForWebPath('/subject/person/mary-aldred')?.kind).toBe('person');
    expect(entryForWebPath('/subject/party/The%20Greens')).toEqual({
      kind: 'party',
      key: 'The Greens',
    });
    // Another site, or a page the app has no native screen for, is no entry.
    expect(entryForWebPath('https://example.com/bill/au-federal-r7534')).toBe(
      null,
    );
    expect(entryForWebPath('/reports')).toBeNull();
  });
  test('Back labels and share paths come from the entry alone', () => {
    expect(entryLabel({ kind: 'bill', key: 'x' })).toBe('Bill');
    expect(entryLabel({ kind: 'text', key: 'x' })).toBe('Bill text');
    expect(entryLabel({ kind: 'person', key: 'x', title: 'Mary Aldred' })).toBe(
      'Mary Aldred',
    );
    expect(sharePath({ kind: 'bill', key: 'au-federal-r7534' })).toBe(
      '/bill/au-federal-r7534',
    );
    expect(sharePath({ kind: 'party', key: 'The Greens' })).toBe(
      '/subject/party/The%20Greens',
    );
    // A person's public slug is not known from the pane's key: no Share.
    expect(sharePath({ kind: 'person', key: 'x' })).toBeNull();
  });
});

describe('list width', () => {
  const window = Dimensions.get('window');
  const screen = Dimensions.get('screen');
  afterEach(() => {
    jest.restoreAllMocks();
    mockLayout.regular = true;
    mockLayout.width = 1180;
    act(() => Dimensions.set({ window, screen }));
  });
  function split(id: string, width: number, fontScale: number) {
    mockLayout.regular = true;
    mockLayout.width = width;
    const size = { width, height: 1024, scale: 2, fontScale };
    act(() => Dimensions.set({ window: size, screen: size }));
    const select = jest.fn();
    const element = () => (
      <SplitLayout
        id={id}
        testID="reading"
        list={<View />}
        selected="a"
        onSelect={select}
        entryKey={(key) => key}
        renderDetail={(key) => <View testID={`detail-${key}`} />}
        empty={null}
      />
    );
    const view = renderScreen(element());
    const control = (id: string) => view.getByTestId(id);
    const list = () =>
      StyleSheet.flatten(control('reading-list').props.style).width;
    return { view, element, control, list, select };
  }

  test.each([
    [1, 300],
    [3.571, 315],
  ])(
    'reserves the divider and leaves both panes readable at 700pt, scale %s',
    (scale, initial) => {
      const { view, control, list, select } = split('narrow', 700, scale);
      expect(list()).toBe(initial);
      const slot = control('split-divider-slot');
      expect(StyleSheet.flatten(slot.props.style)).toEqual({ width: 44 });
      const narrow = view.getByRole('button', { name: 'Narrow list' });
      const widen = view.getByRole('button', { name: 'Widen list' });
      const grip = view.getByRole('adjustable', { name: 'List width' });
      for (const target of [narrow, grip, widen]) {
        expect(StyleSheet.flatten(target.props.style)).toMatchObject({
          width: 44,
          height: 44,
        });
        expect(target.props.hitSlop).toBeUndefined();
      }
      fireEvent.press(widen);
      expect(list()).toBe(328);
      expect(widen).toBeDisabled();
      expect(grip.props.accessibilityValue).toEqual({ text: '328 points' });
      fireEvent.press(narrow);
      expect(list()).toBe(300);
      expect(narrow).toBeDisabled();
      expect(widen).toBeEnabled();
      expect(control('detail-a')).toBeTruthy();
      expect(select).not.toHaveBeenCalled();
    },
  );

  test('drag, tap and accessibility actions share one width across rotation and compact navigation', () => {
    const responder = jest.spyOn(PanResponder, 'create');
    const { view, element, control, list } = split('rotate', 1024, 1);
    const drag = responder.mock.calls.at(-1)![0];
    const adjust = (actionName: string) =>
      fireEvent(control('split-divider'), 'accessibilityAction', {
        nativeEvent: { actionName },
      });
    expect(list()).toBe(341);
    fireEvent.press(control('split-widen'));
    expect(list()).toBe(381);
    adjust('decrement');
    expect(list()).toBe(341);
    adjust('increment');
    expect(list()).toBe(381);
    adjust('activate');
    expect(list()).toBe(381);
    act(() => drag.onPanResponderGrant?.({} as never, {} as never));
    act(() => drag.onPanResponderMove?.({} as never, { dx: 25 } as never));
    expect(list()).toBe(406);
    act(() => drag.onPanResponderMove?.({} as never, { dx: 180 } as never));
    act(() => drag.onPanResponderRelease?.({} as never, {} as never));
    expect(list()).toBe(440);
    expect(control('split-widen')).toBeDisabled();
    for (const width of [700, 699, 1366]) {
      mockLayout.width = width;
      view.rerender(element());
      if (width === 699) {
        expect(view.queryByTestId('split-divider-slot')).toBeNull();
        expect(view.queryByTestId('detail-a')).toBeNull();
      } else {
        expect(list()).toBe(width === 700 ? 328 : 440);
        expect(control('detail-a')).toBeTruthy();
      }
    }
  });
});

describe('split list keys', () => {
  beforeEach(() => {
    mockLayout.regular = true;
  });
  type Entry = { key: string };
  function render(element: React.ReactElement) {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(element);
    });
    mounted.push(tree);
    return tree;
  }
  test('Return is registered with its discoverability title', () => {
    const spec = keyCommandSpecs.find((s) => s.id === 'list-open');
    expect(spec).toMatchObject({
      input: 'return',
      modifiers: [],
      title: 'Open focused row',
    });
  });
  test('Return selects the first row when nothing is selected', () => {
    const onSelect = jest.fn();
    render(
      <SplitLayout<Entry>
        id="t"
        list={<View />}
        selected={null}
        onSelect={onSelect}
        entryKey={(e) => e.key}
        renderDetail={() => null}
        keys={['a', 'b']}
        entryForKey={(key) => ({ key })}
        empty={null}
      />,
    );
    act(() => {
      dispatchKeyCommand('list-open');
    });
    expect(onSelect).toHaveBeenCalledWith({ key: 'a' });
  });
  test('cursor mode: arrows move a highlight without opening, Return opens it, Escape clears it', () => {
    const onOpenKey = jest.fn();
    const onCursor = jest.fn();
    const seen: (string | null)[] = [];
    function Rows() {
      seen.push(useSplitCursor());
      return null;
    }
    const onSelect = jest.fn();
    render(
      <SplitLayout<Entry>
        id="t"
        list={<Rows />}
        selected={null}
        onSelect={onSelect}
        entryKey={(e) => e.key}
        renderDetail={() => null}
        keys={['a', 'b', 'c']}
        onOpenKey={onOpenKey}
        onCursor={onCursor}
        empty={null}
      />,
    );
    act(() => {
      dispatchKeyCommand('list-down');
    });
    act(() => {
      dispatchKeyCommand('list-down');
    });
    expect(seen.at(-1)).toBe('b');
    expect(onCursor).toHaveBeenLastCalledWith('b');
    expect(onOpenKey).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    act(() => {
      dispatchKeyCommand('list-up');
    });
    act(() => {
      dispatchKeyCommand('list-open');
    });
    expect(onOpenKey).toHaveBeenCalledWith('a');
    act(() => {
      dispatchKeyCommand('list-escape');
    });
    expect(seen.at(-1)).toBeNull();
  });
  test('compact width takes no keys (the phone list is unchanged)', () => {
    mockLayout.regular = false;
    const onOpenKey = jest.fn();
    render(
      <SplitLayout<Entry>
        id="t"
        list={<View />}
        selected={null}
        onSelect={jest.fn()}
        entryKey={(e) => e.key}
        renderDetail={() => null}
        keys={['a']}
        onOpenKey={onOpenKey}
        empty={null}
      />,
    );
    expect(dispatchKeyCommand('list-down')).toBe(false);
    expect(dispatchKeyCommand('list-open')).toBe(false);
  });
});

describe('split rows', () => {
  const pressable = (tree: TestRenderer.ReactTestRenderer) =>
    tree.root.find((node) => node.props.accessibilityRole === 'button');
  test('an ordinary row keeps its chevron and has no selected state', () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <LinkRow title="Grayndler" onPress={jest.fn()} />,
      );
    });
    mounted.push(tree);
    expect(pressable(tree).props.accessibilityState).toEqual({
      disabled: false,
    });
    expect(
      tree.root.findAll((node) => node.props.name === 'chevron.right').length,
    ).toBeGreaterThan(0);
  });
  test('every split list selects alike, in navy: the accent is the detail pane’s', () => {
    // One wash for every list. It takes the colours on screen, not an accent.
    expect(selectedWash()).toEqual({
      backgroundColor: colors.navyWash,
      borderColor: colors.lineControl,
    });
    expect(selectedWash(dark)).toEqual({
      backgroundColor: dark.navyWash,
      borderColor: dark.lineControl,
    });
    // The rounded wash and its outline: no leading mark style survives (b65),
    // only the bleed for a 20pt column and for a 16pt one.
    expect(Object.keys(splitRowStyles)).toEqual(['bleed', 'narrow']);
  });
  test('a split row says selected and drops the chevron: the pane is the destination', () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <LinkRow title="Grayndler" onPress={jest.fn()} selected />,
      );
    });
    mounted.push(tree);
    expect(pressable(tree).props.accessibilityState).toEqual({
      disabled: false,
      selected: true,
    });
    expect(
      tree.root.findAll((node) => node.props.name === 'chevron.right'),
    ).toHaveLength(0);
  });
});

test('leaving a selection discards its nested reader but resizing keeps Back', () => {
  mockLayout.regular = true;
  function Detail({ entry }: { entry: string }) {
    const pane = useSplitPane<string>()!;
    return (
      <View testID={entry} onTouchEnd={() => pane.push('text')}>
        {usePaneBar()}
      </View>
    );
  }
  const page = (selected: string) => (
    <SplitLayout
      id="history"
      list={<View />}
      selected={selected}
      onSelect={jest.fn()}
      renderDetail={(entry) => <Detail entry={entry} />}
      entryKey={(entry) => entry}
      empty={null}
    />
  );
  const view = renderScreen(page('levy'));
  fireEvent(view.getByTestId('levy'), 'touchEnd');
  fireEvent.press(view.getByTestId('split-widen'));
  expect(view.getByTestId('text')).toBeTruthy();
  fireEvent.press(view.getByTestId('split-pane-back'));
  fireEvent(view.getByTestId('levy'), 'touchEnd');
  view.rerender(page('other'));
  expect(view.getByTestId('other')).toBeTruthy();
  view.rerender(page('levy'));
  expect(view.queryByTestId('text')).toBeNull();
  expect(view.getByTestId('levy')).toBeTruthy();
  expect(view.queryByTestId('split-pane-back')).toBeNull();
});

test('an initial selection fills a regular pane immediately without changing compact layouts', () => {
  const first = { key: 'first' };
  const select = jest.fn();
  const draw = jest.fn((entry) => <View testID={`initial-${entry.key}`} />);
  mockLayout.regular = true;
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(
      <SplitLayout
        id="initial"
        list={<View />}
        selected={null}
        initialSelection={() => first}
        onSelect={select}
        renderDetail={draw}
        entryKey={(entry) => entry.key}
        empty={<View testID="initial-empty" />}
      />,
    );
  });
  expect(select).toHaveBeenCalledWith(first);
  expect(
    view.root.findAllByProps({ testID: 'initial-first' }).length,
  ).toBeGreaterThan(0);
  act(() => view.unmount());
  select.mockClear();
  draw.mockClear();
  mockLayout.regular = false;
  act(() => {
    view = TestRenderer.create(
      <SplitLayout
        id="compact-initial"
        list={<View testID="compact-list" />}
        selected={null}
        initialSelection={() => first}
        onSelect={select}
        renderDetail={draw}
        entryKey={(entry) => entry.key}
        empty={<View />}
      />,
    );
  });
  expect(select).not.toHaveBeenCalled();
  expect(draw).not.toHaveBeenCalled();
  act(() => view.unmount());
});

// Sweep 2, item 10: no pane bar when it would be empty. A person or an
// electorate has no share path, so its pane drew an empty strip a full touch
// target tall over the record.
test('a person or electorate in the detail pane has no pane bar; a bill keeps Share', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { hasPaneActions } = require('../src/features/split/entry');
  /* eslint-enable @typescript-eslint/no-require-imports */
  type Entry = { kind: string; key: string };
  const person: Entry = { kind: 'person', key: 'casey-fixture' };
  const seat: Entry = { kind: 'electorate', key: 'el_fixture' };
  const bill: Entry = { kind: 'bill', key: 'au-federal-r1' };
  expect(hasPaneActions(person)).toBe(false);
  expect(hasPaneActions(seat)).toBe(false);
  expect(hasPaneActions(bill)).toBe(true);
  expect(hasPaneActions({ kind: 'party', key: 'Labor' })).toBe(true);
  expect(hasPaneActions({ kind: 'doc', key: 'speech-1' })).toBe(true);
  mockLayout.regular = true;
  // A record screen draws the pane bar it is given (Screen's `bar`).
  function PaneDetail({ kind }: { kind: string }) {
    const bar = usePaneBar();
    return <View testID={`detail-${kind}`}>{bar}</View>;
  }
  const draw = (entry: Entry) =>
    TestRenderer.create(
      <SplitLayout<Entry>
        id={`bar-${entry.kind}`}
        list={<View />}
        selected={entry}
        onSelect={jest.fn()}
        renderDetail={(e) => <PaneDetail kind={e.kind} />}
        detailActions={(e) =>
          hasPaneActions(e) ? <View testID="pane-share" /> : null
        }
        entryKey={(e) => `${e.kind}:${e.key}`}
        empty={<View />}
      />,
    );
  for (const [entry, bar] of [
    [person, false],
    [seat, false],
    [bill, true],
  ] as const) {
    let view!: TestRenderer.ReactTestRenderer;
    act(() => {
      view = draw(entry);
    });
    mounted.push(view);
    expect(
      view.root.findAllByProps({ testID: `detail-${entry.kind}` }).length,
    ).toBeGreaterThan(0);
    expect(
      view.root.findAll(
        (n) =>
          typeof n.type === 'string' && n.props.testID === 'split-pane-bar',
      ).length > 0,
    ).toBe(bar);
  }
});

// Sweep 2, item 10: one placeholder voice, with its symbol drawn.
test('an empty pane draws its symbol over its line; a block stays one line', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { EmptyState } = require('../src/design/states');
  const { Icon } = require('../src/design/icon');
  /* eslint-enable @typescript-eslint/no-require-imports */
  let view!: TestRenderer.ReactTestRenderer;
  act(() => {
    view = TestRenderer.create(
      <EmptyState
        size="pane"
        icon="doc.text"
        title="Choose a bill"
        testID="pane-empty"
      />,
    );
  });
  mounted.push(view);
  expect(view.root.findByType(Icon).props.name).toBe('doc.text');
  act(() => {
    view = TestRenderer.create(
      <EmptyState icon="doc.text" message="No matching records." />,
    );
  });
  mounted.push(view);
  expect(view.root.findAllByType(Icon)).toHaveLength(0);
});
