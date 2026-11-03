import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { amountsHidden } from './money';
import type { DesignBase } from './theme';
import type { FontChoice } from './typography';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

/** Day's card in the list: thin border, with or without a faint fill (dev-only comparison, see variants.ts) */
export type DayCardVariant = 'line' | 'wash';
/** Where the day's total sits (dev-only comparison, see variants.ts) */
export type DayTotalVariant = 'beside' | 'caption' | 'footer';

/** design, font, dayCard and dayTotal are dev-only comparison switches; the real app ignores them */
type Settings = {
  theme: ThemePref;
  lang: LangPref;
  design: DesignBase;
  font: FontChoice;
  dayCard: DayCardVariant;
  dayTotal: DayTotalVariant;
  /** the option: tapping the month summary hides its amounts */
  hideByTap: boolean;
  /** the summary's amounts hidden right now (only while hideByTap is on), see amountsHidden */
  hideAmounts: boolean;
};

const DEFAULTS: Settings = {
  theme: 'system',
  lang: 'system',
  design: 'ink',
  font: 'onest',
  dayCard: 'line',
  dayTotal: 'beside',
  hideByTap: true,
  hideAmounts: false,
};
const listeners = new Set<() => void>();

// variants dropped after a comparison fall back to the default
const KNOWN: Partial<Record<keyof Settings, readonly string[]>> = {
  dayCard: ['line', 'wash'],
  dayTotal: ['beside', 'caption', 'footer'],
};

function read(): Settings {
  try {
    const stored = { ...DEFAULTS, ...JSON.parse(Storage.getItemSync('settings') ?? '{}') };
    for (const [k, values] of Object.entries(KNOWN) as [keyof Settings, readonly string[]][]) {
      if (!values.includes(String(stored[k]))) Object.assign(stored, { [k]: DEFAULTS[k] });
    }
    return stored;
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

/** Whether the month summary on the main screen shows "•••• ₸" right now. */
export function useAmountsHidden(): boolean {
  return amountsHidden(useSettings());
}
