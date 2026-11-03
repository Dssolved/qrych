import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { amountsHidden } from './money';
import type { DesignBase } from './theme';
import type { FontChoice } from './typography';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

/** Day header in the list: big day number over weekday and month (dev-only comparison, see variants.ts) */
export type DayHeaderVariant = 'stack' | 'tile';
/** Month summary on the main screen (dev-only comparison, see variants.ts) */
export type SummaryVariant = 'card' | 'row';
/** How days are set apart in the list (dev-only comparison, see variants.ts) */
export type DayGroupVariant = 'card' | 'divider' | 'sticky';

/** design, font, dayHeader, dayGroup and summary are dev-only comparison switches; the real app ignores them */
type Settings = {
  theme: ThemePref;
  lang: LangPref;
  design: DesignBase;
  font: FontChoice;
  dayHeader: DayHeaderVariant;
  dayGroup: DayGroupVariant;
  summary: SummaryVariant;
  /** the option: tapping the month summary hides amounts */
  hideByTap: boolean;
  /** amounts hidden right now (only while hideByTap is on), see amountsHidden */
  hideAmounts: boolean;
};

const DEFAULTS: Settings = {
  theme: 'system',
  lang: 'system',
  design: 'ink',
  font: 'onest',
  dayHeader: 'stack',
  dayGroup: 'card',
  summary: 'card',
  hideByTap: true,
  hideAmounts: false,
};
const listeners = new Set<() => void>();

// variants dropped after a comparison fall back to the default
const KNOWN: Partial<Record<keyof Settings, readonly string[]>> = {
  dayHeader: ['stack', 'tile'],
  dayGroup: ['card', 'divider', 'sticky'],
  summary: ['card', 'row'],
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

/** Whether amounts are shown as "•••• ₸" across the app right now. */
export function useAmountsHidden(): boolean {
  return amountsHidden(useSettings());
}
