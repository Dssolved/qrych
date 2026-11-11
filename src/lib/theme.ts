import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { BASES, type BaseColors, CATEGORY_COLORS } from './palette.generated';
import { useSettings } from './settings';
import { type Typography, TYPOGRAPHY } from './typography';

// Palette principles (docs/DECISIONS.md → «Палитра»):
// - the UI is near-monochrome; color only carries meaning: money (expense/income) and categories
// - the accent never competes with expense red or income green
// - colors are built in OKLCH: equal lightness looks equally heavy, so no category shouts
// - WCAG: text ≥ 7:1, secondary ≥ 4.5:1, chart fills ≥ 3:1, in both themes
// Colors are generated: edit scripts/palette/oklch.mjs, run `npm run palette`.
// The palette is «Чернила» (ink); the alternatives once compared in QRych Dev were removed 2026-11-11.

export type Palette = BaseColors & {
  scheme: 'light' | 'dark';
  /** translucent tint for pressed rows and tiles */
  ripple: string;
  overlay: string;
  /** shadows of floating banners: black in both themes, its strength set by shadowOpacity */
  shadow: string;
  categories: (typeof CATEGORY_COLORS)['dark'];
};

const palettes = new Map<string, Palette>();

function palette(scheme: 'light' | 'dark'): Palette {
  let p = palettes.get(scheme);
  if (!p) {
    p = {
      ...BASES.ink[scheme],
      scheme,
      ripple: scheme === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)',
      overlay: scheme === 'dark' ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)',
      shadow: '#000',
      categories: CATEGORY_COLORS[scheme],
    };
    palettes.set(scheme, p);
  }
  return p;
}

export function usePalette(): Palette {
  const system = useColorScheme();
  const { theme } = useSettings();
  const scheme = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  return palette(scheme);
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

/** The app's type scale; a hook so screens read it the same way as the palette. */
export const useTypography = (): Typography => TYPOGRAPHY;

/** `const useStyles = makeStyles((c, t) => StyleSheet.create({ title: { ...t.title, color: c.text } }))` */
export function makeStyles<T>(factory: (c: Palette, t: Typography) => T) {
  return function useStyles() {
    const c = usePalette();
    const t = useTypography();
    return useMemo(() => factory(c, t), [c, t]);
  };
}
