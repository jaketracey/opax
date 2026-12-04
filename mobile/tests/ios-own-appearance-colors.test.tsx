import { act } from 'react';
import { AccessibilityInfo, Appearance, Platform } from 'react-native';
import TestRenderer from 'react-test-renderer';
import {
  setAppearance,
  startAppearance,
} from '../src/design/appearance-setting';
import {
  dark,
  darkHighContrast,
  light,
  lightHighContrast,
} from '../src/design/palette';
import { colors as dynamicColors } from '../src/design/tokens';
import {
  currentColors,
  makeStyles,
  useColors,
  type Colors,
} from '../src/design/use-colors';

// The app in its own appearance on iOS (TestFlight 1.1.7, 4 Dec 2026). React
// Native resolves a view's background in the view's traits, which follow
// `Appearance.setColorScheme`, but a border or outline colour in the phone's
// appearance. With the app Light on a Dark phone every raised card drew the
// dark `raisedOutline` around a light card. So Light and Dark hand out hex
// roles on iOS, as Android always has; Match phone keeps the dynamic ones.

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => {
  class File {
    path: string;
    constructor(directory: string, name: string) {
      this.path = `${directory}/${name}`;
    }
    get exists() {
      return mockFiles.has(this.path);
    }
    textSync() {
      return mockFiles.get(this.path)!;
    }
    write(text: string) {
      mockFiles.set(this.path, text);
    }
  }
  return { File, Paths: { document: 'documents' } };
});
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { userInterfaceStyle: 'automatic', extra: {} } },
}));
const STORED = 'documents/opax-appearance-v1.json';

const originalOS = Platform.OS;
let phone: 'light' | 'dark';
let increaseContrast: ((on: boolean) => void) | undefined;
beforeEach(() => {
  Platform.OS = 'ios';
  mockFiles.clear();
  phone = 'light';
  // The phone's own appearance: what a border colour would resolve in.
  jest.spyOn(Appearance, 'getColorScheme').mockImplementation(() => phone);
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockImplementation((event: string, handler: unknown) => {
      if (event === 'darkerSystemColorsChanged')
        increaseContrast = handler as (on: boolean) => void;
      return { remove: () => undefined } as never;
    });
  startAppearance();
});
afterEach(() => {
  act(() => increaseContrast?.(false));
  act(() => setAppearance('system'));
  Platform.OS = originalOS;
  jest.restoreAllMocks();
});

function mount() {
  const seen: Colors[] = [];
  function Probe() {
    seen.push(useColors());
    return null;
  }
  act(() => {
    TestRenderer.create(<Probe />);
  });
  return seen;
}

test('Match phone keeps the dynamic set, whatever the phone shows', () => {
  expect(mount().at(-1)).toBe(dynamicColors);
  expect(currentColors()).toBe(dynamicColors);
  phone = 'dark';
  expect(mount().at(-1)).toBe(dynamicColors);
  expect(currentColors()).toBe(dynamicColors);
});

test('Light on a dark phone is the light hex set, outline and all', () => {
  phone = 'dark';
  act(() => setAppearance('light'));
  const colors = mount().at(-1)!;
  expect(colors).toBe(light);
  expect(colors.raisedOutline).toBe(light.raisedOutline);
  expect(colors.raisedOutline).not.toBe(dark.raisedOutline);
  expect(currentColors()).toBe(light);
});

test('Dark on a light phone is the dark hex set', () => {
  act(() => setAppearance('dark'));
  const colors = mount().at(-1)!;
  expect(colors).toBe(dark);
  expect(colors.raisedOutline).toBe('#3A3F36');
  expect(currentColors()).toBe(dark);
});

test('a mounted screen draws again on each choice and returns to the dynamic set', () => {
  const seen = mount();
  expect(seen).toEqual([dynamicColors]);
  act(() => setAppearance('dark'));
  expect(seen.at(-1)).toBe(dark);
  act(() => setAppearance('light'));
  expect(seen.at(-1)).toBe(light);
  act(() => setAppearance('system'));
  expect(seen.at(-1)).toBe(dynamicColors);
  expect(seen).toHaveLength(4);
});

test('Increase Contrast lays its set over the chosen palette', () => {
  act(() => setAppearance('light'));
  const seen = mount();
  expect(seen.at(-1)).toBe(light);
  act(() => increaseContrast?.(true));
  expect(seen.at(-1)).toEqual({ ...light, ...lightHighContrast });
  expect(seen.at(-1)!.inkSoft).toBe(lightHighContrast.inkSoft);
  expect(currentColors()).toBe(seen.at(-1));

  act(() => setAppearance('dark'));
  expect(seen.at(-1)).toEqual({ ...dark, ...darkHighContrast });
  expect(seen.at(-1)!.inkSoft).toBe(darkHighContrast.inkSoft);
  // A role the set does not strengthen keeps the palette's value.
  expect(seen.at(-1)!.paper).toBe(dark.paper);

  act(() => increaseContrast?.(false));
  expect(seen.at(-1)).toBe(dark);
});

test('Increase Contrast changes nothing drawn while the app follows the phone', () => {
  const seen = mount();
  act(() => increaseContrast?.(true));
  expect(seen).toEqual([dynamicColors]);
});

test('a stored choice is in force before the first draw', () => {
  mockFiles.set(STORED, JSON.stringify({ appearance: 'light' }));
  phone = 'dark';
  startAppearance();
  expect(currentColors()).toBe(light);
  expect(mount()).toEqual([light]);
});

test('makeStyles builds a sheet per chosen appearance', () => {
  const factory = jest.fn((c: Colors) => ({ outline: c.raisedOutline }));
  const useStyles = makeStyles(factory);
  const sheets: { outline: unknown }[] = [];
  function Probe() {
    sheets.push(useStyles());
    return null;
  }
  act(() => {
    TestRenderer.create(<Probe />);
  });
  expect(sheets.at(-1)!.outline).toBe(dynamicColors.raisedOutline);
  act(() => setAppearance('light'));
  expect(sheets.at(-1)!.outline).toBe(light.raisedOutline);
  act(() => setAppearance('dark'));
  expect(sheets.at(-1)!.outline).toBe(dark.raisedOutline);
  expect(factory).toHaveBeenCalledTimes(3);
});
