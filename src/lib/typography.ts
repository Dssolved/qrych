import type { TextStyle } from 'react-native';

// Type scale: roles set size and line height; weight is the role's default and can be overridden
// in place (fontWeight works because the family registers its weights under one name).
// Onest, the app font, is embedded natively by the expo-font config plugin (app.json): it is there
// from the first frame, nothing to load. (Inter and Manrope were compared in QRych Dev and removed 2026-11-11.)
const FAMILY = 'Onest';

// [size, weight, lineHeight]
const SCALE = {
  amount: [44, '700', 52],
  display: [34, '700', 40],
  largeTitle: [28, '700', 34],
  key: [26, '500', 32],
  title: [20, '700', 26],
  lead: [18, '400', 24],
  headline: [17, '600', 22],
  body: [16, '400', 22],
  callout: [15, '400', 20],
  subhead: [14, '400', 19],
  footnote: [13, '400', 18],
  caption: [12, '400', 16],
  micro: [11, '500', 13],
  tag: [10, '600', 12],
} as const satisfies Record<string, readonly [number, TextStyle['fontWeight'], number]>;

/**
 * Emoji used as icons (category tiles, rows): not text to read, so they sit outside the roles, but in one
 * place with them (C3 of the 2026-11-10 audit).
 */
export const EMOJI = { row: 20, tile: 22, big: 24 } as const;

export type TypeRole = keyof typeof SCALE;
export type Typography = Record<TypeRole, TextStyle> & { family: string | undefined };

const roles = Object.fromEntries(
  Object.entries(SCALE).map(([role, [fontSize, fontWeight, lineHeight]]) => [role, { fontFamily: FAMILY, fontSize, fontWeight, lineHeight }]),
) as Record<TypeRole, TextStyle>;

/** The app's type scale in Onest. */
export const TYPOGRAPHY: Typography = { ...roles, family: FAMILY };
