import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { useSettings } from './settings';

// Provisional palette: structure (tokens) is final, values will be replaced in the design pass.
export type Palette = {
  scheme: 'light' | 'dark';
  bg: string;
  surface: string;
  surfaceAlt: string;
  pressed: string;
  border: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  onAccent: string;
  expense: string;
  income: string;
  /** translucent tint for pressed rows and tiles */
  ripple: string;
  warning: string;
  danger: string;
  overlay: string;
};

const dark: Palette = {
  scheme: 'dark',
  bg: '#141518',
  surface: '#1E1F23',
  surfaceAlt: '#27282D',
  pressed: '#2F3036',
  border: '#2E3035',
  text: '#F3F3F5',
  muted: '#9A9CA3',
  faint: '#6A6C73',
  accent: '#FF6B5E',
  onAccent: '#FFFFFF',
  expense: '#FF6464',
  income: '#4CC38A',
  ripple: 'rgba(255,255,255,0.07)',
  warning: '#F5A524',
  danger: '#FF453A',
  overlay: 'rgba(0,0,0,0.55)',
};

const light: Palette = {
  scheme: 'light',
  bg: '#F4F4F6',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEDF0',
  pressed: '#E2E3E7',
  border: '#E1E2E6',
  text: '#16171A',
  muted: '#62656D',
  faint: '#9A9CA3',
  accent: '#F0533F',
  onAccent: '#FFFFFF',
  expense: '#E5484D',
  income: '#1F9D63',
  ripple: 'rgba(0,0,0,0.05)',
  warning: '#B97000',
  danger: '#D92D20',
  overlay: 'rgba(0,0,0,0.35)',
};

export function usePalette(): Palette {
  const system = useColorScheme();
  const { theme } = useSettings();
  const scheme = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  return scheme === 'light' ? light : dark;
}

export function navTheme(c: Palette): Theme {
  const base = c.scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.bg, text: c.text, border: c.border },
  };
}

/** `const useStyles = makeStyles((c) => StyleSheet.create({...}))` */
export function makeStyles<T>(factory: (c: Palette) => T) {
  return function useStyles() {
    const c = usePalette();
    return useMemo(() => factory(c), [c]);
  };
}
