import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import type { DesignBase } from './theme';
import type { FontChoice } from './typography';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

/** Day header in the list: big day number over weekday and month (dev-only comparison, see variants.ts) */
export type DayHeaderVariant = 'stack' | 'line' | 'tile';
/** Month summary on the main screen (dev-only comparison, see variants.ts) */
export type SummaryVariant = 'card' | 'row' | 'bare';

/** design, font, dayHeader and summary are dev-only comparison switches; the real app ignores them */
type Settings = {
  theme: ThemePref;
  lang: LangPref;
  design: DesignBase;
  font: FontChoice;
  dayHeader: DayHeaderVariant;
  summary: SummaryVariant;
  /** amounts on the main screen shown as "•••• ₸"; toggled by tapping the summary */
  hideAmounts: boolean;
};

const DEFAULTS: Settings = {
  theme: 'system',
  lang: 'system',
  design: 'ink',
  font: 'onest',
  dayHeader: 'stack',
  summary: 'card',
  hideAmounts: false,
};
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(Storage.getItemSync('settings') ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

let current = read();

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  Storage.setItemSync('settings', JSON.stringify(current));
  listeners.forEach((l) => l());
}

export const getSettings = () => current;

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
