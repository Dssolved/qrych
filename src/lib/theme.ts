import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { BASES, type BaseColors, CATEGORY_COLORS } from './palette.generated';
import { useSettings } from './settings';
import { type FontChoice, type Typography, typography } from './typography';

// Palette principles (docs/DECISIONS.md → «Палитра»):
// - the UI is near-monochrome; color only carries meaning: money (expense/income) and categories
// - the accent never competes with expense red or income green
// - colors are built in OKLCH: equal lightness looks equally heavy, so no category shouts
// - WCAG: text ≥ 7:1, secondary ≥ 4.5:1, chart fills ≥ 3:1, in both themes
// Colors are generated: edit scripts/palette/oklch.mjs, run `npm run palette`.
// `ink` is the design; `indigo` and `slate` stay as alternatives, switchable only in QRych Dev.

export type DesignBase = keyof typeof BASES;
export const DESIGN_BASES = Object.keys(BASES) as DesignBase[];

export type Palette = BaseColors & {
  scheme: 'light' | 'dark';
  /** translucent tint for pressed rows and tiles */
  ripple: string;
  overlay: string;
  categories: (typeof CATEGORY_COLORS)['dark'];
};

const palettes = new Map<string, Palette>();

function palette(base: DesignBase, scheme: 'light' | 'dark'): Palette {
  const key = `${base}-${scheme}`;
  let p = palettes.get(key);
  if (!p) {
    p = {
      ...BASES[base][scheme],
      scheme,
      ripple: scheme === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)',
      overlay: scheme === 'dark' ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)',
      categories: CATEGORY_COLORS[scheme],
    };
    palettes.set(key, p);
  }
  return p;
}

export function usePalette(): Palette {
  const system = useColorScheme();
  const { theme, design } = useSettings();
  const scheme = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  // alternatives are a dev-only comparison tool; the real app is always ink
  return palette(__DEV__ ? design : 'ink', scheme);
}

/** Color and soft tint for a category by its built-in key; neutral gray for custom ones. */
export function categoryColor(c: Palette, key: string | null | undefined) {
  const root = key?.split('.')[0];
  const k = (key && key in c.categories ? key : root) as keyof Palette['categories'] | undefined;
  return (k && c.categories[k]) || c.categories.other;
}

/** The palette's colors to pick from for anything that is not income. */
export const expenseColorKeys = (c: Palette) => Object.keys(c.categories).filter((key) => !key.startsWith('income.'));

export function navTheme(c: Palette): Theme {
  const base = c.scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.bg, text: c.text, border: c.border },
  };
}

/** Default font of the app; the others are a dev-only comparison, like the palettes. */
export const APP_FONT: FontChoice = 'onest';

export function useTypography(): Typography {
  const { font } = useSettings();
  return typography(__DEV__ ? font : APP_FONT);
}

/** `const useStyles = makeStyles((c, t) => StyleSheet.create({ title: { ...t.title, color: c.text } }))` */
export function makeStyles<T>(factory: (c: Palette, t: Typography) => T) {
  return function useStyles() {
    const c = usePalette();
    const t = useTypography();
    return useMemo(() => factory(c, t), [c, t]);
  };
}
