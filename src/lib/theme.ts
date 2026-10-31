import { DarkTheme, type Theme } from 'expo-router';

export const colors = {
  bg: '#1c1d22',
  card: '#26272d',
  cardPressed: '#30313a',
  border: '#34353c',
  text: '#f2f2f5',
  muted: '#9a9ba3',
  accent: '#ff6b5e',
  expense: '#ff6b5e',
  income: '#5ea8ff',
  warning: '#f5a524',
  danger: '#ff453a',
};

export const navTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.border,
  },
};
