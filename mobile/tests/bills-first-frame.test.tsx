import { Host } from '@expo/ui/swift-ui';
import { act } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import TestRenderer from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { PopUpButton, SegmentedPicker } from '../src/design/controls';
import { ScopeControl } from '../src/features/bills/BillsList';
import * as measure from '../src/features/money/map/measure';

// Build 82, the closed iPhone Duo: Bills opened on the segmented scope
// control and swapped it for the "Showing" row a frame later. The first
// frame is now the control the list settles on.

let mockBarEdge: 'unspecified' | 'trailing' = 'trailing';
jest.mock('../modules/opax-root-bar', () => ({
  RootBar: null,
  useVerticalBarEdge: () => mockBarEdge,
}));
jest.mock('expo-router', () => ({
  useIsPreview: () => false,
  useSegments: () => [],
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), setParams: jest.fn() },
  useNavigation: () => ({ setParams: jest.fn(), setOptions: jest.fn() }),
  useIsFocused: () => true,
  Stack: { Screen: () => null },
}));
jest.mock('../src/api/runtime', () => ({
  catalogs: { bills: jest.fn(), billIndexRow: () => null },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 466, height: 678, scale: 3, fontScale: 1 });
});
afterEach(() => {
  mockBarEdge = 'trailing';
  jest.restoreAllMocks();
});

test.each(['trailing', 'unspecified'] as const)(
  'a standalone month picker uses the same inset as a row with the bar %s',
  (edge) => {
    mockBarEdge = edge;
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <PopUpButton
          label="Month"
          value="2026-08"
          options={[{ value: '2026-08', label: 'August 2026' }]}
          onChange={() => undefined}
        />,
      );
    });
    expect(renderer.root.findByType(Host).props.ignoreSafeArea).toBe(
      edge === 'trailing' ? 'container' : undefined,
    );
    act(() => renderer.unmount());
  },
);

describe("the Bills list's scope control", () => {
  /** The control's own width, then each label's, as read before paint. */
  function frames(width: number, widest = 113) {
    const read = [width, widest, 46, 16];
    let call = 0;
    jest
      .spyOn(measure, 'frameOf')
      .mockImplementation(() => ({ width: read[call++ % 4]!, height: 18 }));
  }
  function open(right: number, left = 0) {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <SafeAreaInsetsContext.Provider
          value={{ top: 0, bottom: 0, left, right }}
        >
          <ScopeControl value="before" onChange={() => undefined} />
        </SafeAreaInsetsContext.Provider>,
      );
    });
    // No layout event has been sent: this is the first frame drawn.
    const segments = renderer.root.findAllByType(SegmentedPicker).length;
    if (!segments)
      expect(renderer.root.findByType(Host).props.ignoreSafeArea).toBe(
        mockBarEdge === 'trailing' ? 'container' : undefined,
      );
    act(() => renderer.unmount());
    return segments ? 'segments' : 'row';
  }

  test('laid out before its tab has the rail inset, it opens on the row it settles on', () => {
    // 426 pt before the 84 pt rail inset arrives, 342 pt after: a third of
    // 342 does not hold "Before parliament" (113 + 24).
    frames(426);
    expect(open(84)).toBe('row');
  });

  test('a narrow horizontal layout keeps the default picker safe area', () => {
    mockBarEdge = 'unspecified';
    frames(342);
    expect(open(0)).toBe('row');
  });

  test('a width the window has room for is used as it is', () => {
    frames(426);
    expect(open(0)).toBe('segments');
    frames(342);
    expect(open(84)).toBe('row');
  });

  test('an iPhone in landscape keeps the width it measured: content runs under its side insets', () => {
    // 874 pt wide with 59 pt insets each side. The list is 834 pt, a third
    // of which holds a 230 pt label; 118 pt less would not, and Bills at a
    // larger text size showed the row where its segments fit.
    mockBarEdge = 'unspecified';
    jest
      .mocked(useWindowDimensions)
      .mockReturnValue({ width: 874, height: 402, scale: 3, fontScale: 1 });
    frames(834, 230);
    expect(open(59, 59)).toBe('segments');
  });
});
