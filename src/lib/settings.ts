import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { amountsHidden } from './money';
import type { DesignBase } from './theme';
import type { FontChoice } from './typography';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

/** Manual entry, where the amount sits after its step: where it was typed, or centered in the free space (dev-only comparison) */
export type EntryPosVariant = 'steady' | 'center';

/** design, font and entryPos are dev-only comparison switches; the real app ignores them */
type Settings = {
  theme: ThemePref;
  lang: LangPref;
  design: DesignBase;
  font: FontChoice;
  entryPos: EntryPosVariant;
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
  entryPos: 'steady',
  hideByTap: true,
  hideAmounts: false,
};
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    const stored = JSON.parse(Storage.getItemSync('settings') ?? '{}');
    // only known keys: leftovers of removed dev switches (dayHeader, summary...) are dropped
    const known = Object.keys(DEFAULTS).filter((k) => k in stored);
    return { ...DEFAULTS, ...Object.fromEntries(known.map((k) => [k, stored[k]])) };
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

export const ENTRY_POS_VARIANTS: EntryPosVariant[] = ['steady', 'center'];

/** Where the manual entry's amount sits, compared in QRych Dev; the real app keeps it steady. */
export function useEntryPos(): EntryPosVariant {
  const { entryPos } = useSettings();
  return __DEV__ ? entryPos : 'steady';
}
