import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { amountsHidden } from './money';
import type { DesignBase } from './theme';
import type { FontChoice } from './typography';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

/** Manual entry, top of the screen: big amount with a category pill, or a preview of the list row (dev-only comparison) */
export type EntryTopVariant = 'hero' | 'row';
/** Manual entry, details step: a card of rows, or a row of chips (dev-only comparison) */
export type EntryDetailsVariant = 'card' | 'chips';

/** design, font, entryTop and entryDetails are dev-only comparison switches; the real app ignores them */
type Settings = {
  theme: ThemePref;
  lang: LangPref;
  design: DesignBase;
  font: FontChoice;
  entryTop: EntryTopVariant;
  entryDetails: EntryDetailsVariant;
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
  entryTop: 'hero',
  entryDetails: 'card',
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

export const ENTRY_TOP_VARIANTS: EntryTopVariant[] = ['hero', 'row'];
export const ENTRY_DETAILS_VARIANTS: EntryDetailsVariant[] = ['card', 'chips'];

/** Manual entry layouts being compared in QRych Dev; the real app uses hero + card. */
export function useEntryVariants(): { top: EntryTopVariant; details: EntryDetailsVariant } {
  const { entryTop, entryDetails } = useSettings();
  return __DEV__ ? { top: entryTop, details: entryDetails } : { top: 'hero', details: 'card' };
}
