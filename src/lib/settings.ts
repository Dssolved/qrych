import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import type { SearchFilters } from './search';
import { DEFAULT_STATS_BLOCKS, knownStatsBlocks, type StatsBlock } from './statsBlocks';

// Small persistent key-value settings (SQLite-backed, synchronous reads).

export type ThemePref = 'system' | 'light' | 'dark';
export type LangPref = 'system' | 'ru' | 'en';

type Settings = {
  theme: ThemePref;
  lang: LangPref;
  /** daily backup into a folder on the phone (Storage Access Framework); see db/backupFiles.ts */
  autoBackup: boolean;
  /** the picked folder's URI, kept with a persistable permission */
  backupDir: string | null;
  /** local time of the last automatic or "save now" backup, "YYYY-MM-DDTHH:mm:ss" */
  lastBackupAt: string | null;
  /** the folder can't be reached: the main screen and settings ask to pick it again; auto backup stays on and retries */
  backupDirLost: boolean;
  /** local time of the last auto backup attempt that failed; cleared by a good one */
  backupFailedAt: string | null;
  /** QRych Dev: show the backup alert without breaking the folder */
  devBackupAlert: 'real' | 'folderLost' | 'failing';
  /** QRych Dev: the tab bar on Android — the system one or the floating island (wave 13, two looks to compare) */
  devTabBar: 'native' | 'island';
  /** QRych Dev: show the failed-migration screen without breaking the database (until «Close (dev)») */
  devFailMigration: boolean;
  /** the month summary's amounts are hidden right now: a tap on it switches this */
  hideAmounts: boolean;
  /** added by hand in settings: suggested even before any operation has them */
  savedTags: string[];
  /** the default tags were offered once: deleting one must not bring it back */
  defaultTagsAdded: boolean;
  savedPlaces: string[];
  /** palette color keys of tags; a tag without one takes the accent */
  tagColors: Record<string, string>;
  /** the Stats tab's blocks, in the order shown */
  statsBlocks: StatsBlock[];
  /** the search screen's last searches, newest first: the text and the filters with it */
  recentSearches: { query: string; filters: SearchFilters }[];
  /** an account's mismatch with the bank the user hid: account id → the push it was found by (wave 11) */
  reconcileHidden: Record<string, number>;
  /** deposit numbers from interest pushes the user said are not theirs: not asked about again */
  depositNotMine: string[];
  /** entry by fingerprint / face / the phone's PIN (components/AppLock); not in the backup: it belongs to this phone */
  appLock: boolean;
};

const DEFAULTS: Settings = {
  theme: 'system',
  lang: 'system',
  hideAmounts: false,
  savedTags: [],
  defaultTagsAdded: false,
  savedPlaces: [],
  tagColors: {},
  statsBlocks: DEFAULT_STATS_BLOCKS,
  recentSearches: [],
  reconcileHidden: {},
  depositNotMine: [],
  appLock: false,
  autoBackup: false,
  backupDir: null,
  lastBackupAt: null,
  backupDirLost: false,
  backupFailedAt: null,
  devBackupAlert: 'real',
  devFailMigration: false,
  devTabBar: 'island',
};
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    const stored = JSON.parse(Storage.getItemSync('settings') ?? '{}');
    // only known keys: leftovers of removed dev switches (dayHeader, summary...) are dropped
    const known = Object.keys(DEFAULTS).filter((k) => k in stored);
    const settings: Settings = { ...DEFAULTS, ...Object.fromEntries(known.map((k) => [k, stored[k]])) };
    return 'statsBlocks' in stored ? { ...settings, statsBlocks: knownStatsBlocks(stored.statsBlocks) } : settings;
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

export function resetSettings() {
  current = DEFAULTS;
  Storage.setItemSync('settings', JSON.stringify(current));
  listeners.forEach((l) => l());
}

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
  return useSettings().hideAmounts;
}
