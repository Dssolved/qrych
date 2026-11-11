// The settings a backup carries along with the database: what the person made by hand and would
// miss after a restore on another phone or a reinstall. Pure, so it is tested without storage.
import { STATS_BLOCKS, type StatsBlock } from './statsBlocks';

export type BackupSettings = {
  savedTags: string[];
  savedPlaces: string[];
  tagColors: Record<string, string>;
  statsBlocks: StatsBlock[];
};

/** The part of the settings that goes into a backup file. */
export function pickBackupSettings(s: BackupSettings): BackupSettings {
  return { savedTags: s.savedTags, savedPlaces: s.savedPlaces, tagColors: s.tagColors, statsBlocks: s.statsBlocks };
}

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...new Set(v as string[])] : undefined;

/**
 * Reads the settings from a backup file, keeping only what is well-formed: a field that is missing
 * or broken is left out, and the setting on the phone stays as it is. Null when the backup has no
 * settings at all (written before 2026-11-11): then nothing on the phone changes.
 */
export function readBackupSettings(raw: unknown): Partial<BackupSettings> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<BackupSettings> = {};
  const tags = strings(r.savedTags);
  if (tags) out.savedTags = tags;
  const places = strings(r.savedPlaces);
  if (places) out.savedPlaces = places;
  if (r.tagColors && typeof r.tagColors === 'object' && !Array.isArray(r.tagColors)) {
    out.tagColors = Object.fromEntries(Object.entries(r.tagColors).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  }
  // a block a newer version added is dropped, not shown as an unknown one
  const blocks = strings(r.statsBlocks);
  if (blocks) out.statsBlocks = blocks.filter((b): b is StatsBlock => (STATS_BLOCKS as readonly string[]).includes(b));
  return out;
}
