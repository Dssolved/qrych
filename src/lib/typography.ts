import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Onest_700Bold } from '@expo-google-fonts/onest';
import type { TextStyle } from 'react-native';

// Type scale: roles set size and line height; weight is the role's default and can be overridden
// in place (fontWeight works because every family registers its weights under one name).

export type FontChoice = 'system' | 'inter' | 'onest' | 'manrope';
export const FONT_CHOICES: FontChoice[] = ['inter', 'onest', 'manrope', 'system'];

/** useFonts() input: one family name per typeface, faces registered by weight */
export const FONT_FAMILIES = [
  {
    fontFamily: 'Inter',
    fontDefinitions: [
      { path: Inter_400Regular, weight: 400 },
      { path: Inter_500Medium, weight: 500 },
      { path: Inter_600SemiBold, weight: 600 },
      { path: Inter_700Bold, weight: 700 },
    ],
  },
  {
    fontFamily: 'Onest',
    fontDefinitions: [
      { path: Onest_400Regular, weight: 400 },
      { path: Onest_500Medium, weight: 500 },
      { path: Onest_600SemiBold, weight: 600 },
      { path: Onest_700Bold, weight: 700 },
    ],
  },
  {
    fontFamily: 'Manrope',
    fontDefinitions: [
      { path: Manrope_400Regular, weight: 400 },
      { path: Manrope_500Medium, weight: 500 },
      { path: Manrope_600SemiBold, weight: 600 },
      { path: Manrope_700Bold, weight: 700 },
    ],
  },
];

const FAMILY: Record<FontChoice, string | undefined> = {
  system: undefined,
  inter: 'Inter',
  onest: 'Onest',
  manrope: 'Manrope',
};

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

export type TypeRole = keyof typeof SCALE;
export type Typography = Record<TypeRole, TextStyle> & { family: string | undefined };

const cache = new Map<FontChoice, Typography>();

export function typography(font: FontChoice): Typography {
  let t = cache.get(font);
  if (!t) {
    const fontFamily = FAMILY[font];
    const roles = Object.fromEntries(
      Object.entries(SCALE).map(([role, [fontSize, fontWeight, lineHeight]]) => [
        role,
        { fontFamily, fontSize, fontWeight, lineHeight },
      ]),
    ) as Record<TypeRole, TextStyle>;
    t = { ...roles, family: fontFamily };
    cache.set(font, t);
  }
  return t;
}
