import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import type { DesignBase } from './theme';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

type Settings = { theme: ThemePref; lang: LangPref; design: DesignBase };

const DEFAULTS: Settings = { theme: 'system', lang: 'system', design: 'ink' };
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
