import briefing from './appearance-overrides';
import {
  dark as baseDark,
  darkHighContrast as baseDarkContrast,
  light as baseLight,
  lightHighContrast as baseLightContrast,
  type Role,
} from './tokens.generated';

export {
  partyColors,
  partyColorsDark,
  partyWashes,
  partyWashesDark,
} from './tokens.generated';
export type { PartyKey, Role } from './tokens.generated';
export type Palette = Record<Role, string>;

// Match the Daily Brief's web surfaces and links on iOS. Keep the shared
// semantic roles and Android palette in the generated source. Apply this
// before constructing dynamic colours so UIKit and manual themes agree.
export const light: Palette = { ...baseLight, ...briefing.light };
export const dark: Palette = { ...baseDark, ...briefing.dark };
export const lightHighContrast: Partial<Palette> = { ...baseLightContrast, ...briefing.lightHighContrast };
export const darkHighContrast: Partial<Palette> = { ...baseDarkContrast, ...briefing.darkHighContrast };

/** Hex palette at the native drawing and contrast boundaries. UI uses colors. */
export function paletteFor(scheme: 'light' | 'dark'): Palette {
  return scheme === 'dark' ? dark : light;
}
