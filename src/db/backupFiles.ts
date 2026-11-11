// Backup files: share a backup, restore one picked by the user (with a snapshot to go back to),
// and the daily auto backup into a folder the user picked (Storage Access Framework, new
// expo-file-system API: the picked folder keeps a persistable permission, no native rebuild).
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteBindParams } from 'expo-sqlite';

import { toLocalIso } from '@/lib/dates';
import { autoBackupDue, backupFileName as fileName, KEEP, ownBackups } from '@/lib/backupSchedule';
import { pickBackupSettings, readBackupSettings } from '@/lib/backupSettings';
import { getSettings, updateSettings } from '@/lib/settings';

import migrations from '../../drizzle/migrations';
import { type Backup, type BackupError, type BackupSummary, dumpDatabase, parseBackup, restoreBackup, type Sql } from './backup';
import { sqlite } from './client';
import { clearMonthCache } from './monthCache';
import { refreshAfterRestore } from './repo';

/** The app database as the plain-SQL executor backup.ts and mmWrite.ts work with. */
export const sql: Sql = {
  exec: (s) => sqlite.execSync(s),
  run: (s, params) => void sqlite.runSync(s, params as SQLiteBindParams),
  all: (s, params = []) => sqlite.getAllSync<Record<string, unknown>>(s, params as SQLiteBindParams),
};

/** SQL of every migration by its index: data migrations are replayed over old backups. */
const migrationSql: Record<number, string> = Object.fromEntries(
  Object.entries(migrations.migrations as Record<string, string>).map(([k, v]) => [Number(k.slice(1)), v]),
);

/** The database and the hand-made settings (tags, places, tag colors, stats blocks) in one file. */
const backupJson = () => JSON.stringify({ ...dumpDatabase(sql, toLocalIso(new Date())), settings: pickBackupSettings(getSettings()) });

/** Puts back the settings a backup carries; a backup without them leaves the phone's as they are. */
function applyBackupSettings(backup: Backup) {
  const settings = readBackupSettings((backup as { settings?: unknown }).settings);
  // the default tags count as offered: a restored list without one of them must stay that way
  if (settings) updateSettings({ ...settings, defaultTagsAdded: true });
}

/** Writes a backup and opens the share sheet. */
export async function exportBackup() {
  const json = backupJson();
  const file = new File(Paths.cache, fileName(toLocalIso(new Date())));
  if (file.exists) file.delete();
  file.create();
  file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Бэкап Кьюарыча' });
}

// ---------- ways out when something broke (error screen, failed migration) ----------

/** A file in the cache with today's date in the name, replacing an earlier one. */
function cacheFile(name: string) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  return file;
}

/**
 * The database file itself, as SQLite sees it: `serializeSync` reads through the connection, so
 * what is still in the WAL is included (the main file alone may miss the latest writes). The way
 * out when a JSON backup can't be built — it needs no schema, no drizzle, no migrations.
 */
export async function shareDatabaseFile() {
  const file = cacheFile(`qrych-database-${toLocalIso(new Date()).slice(0, 10)}.db`);
  await file.write(sqlite.serializeSync());
  await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: 'QRych' });
}

/** The newest auto backup in the picked folder, or null when there is none or the folder can't be read. */
function lastFolderBackup(): File | null {
  const { backupDir } = getSettings();
  if (!backupDir) return null;
  try {
    const files = new Directory(backupDir).list().filter((f): f is File => f instanceof File);
    const newest = ownBackups(files.map((f) => f.name)).at(-1);
    return files.find((f) => f.name === newest) ?? null;
  } catch {
    return null;
  }
}

export const hasFolderBackup = () => lastFolderBackup() !== null;

/** Shares the newest auto backup: a file that is known to restore. Copied to the cache first — the share sheet wants a file of the app. */
export async function shareFolderBackup() {
  const source = lastFolderBackup();
  if (!source) throw new Error('no backup in the folder');
  const file = cacheFile(source.name);
  await file.write(await source.text());
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'QRych' });
}

/** A JSON backup if it can still be built, the database file otherwise. */
export async function shareRescueBackup() {
  try {
    await exportBackup();
  } catch {
    await shareDatabaseFile();
  }
}

export type Picked ={ backup: Backup; summary: BackupSummary } | { error: BackupError } | null;

/** Lets the user pick a backup file and checks it; null when the picker was closed. */
export async function pickBackup(): Promise<Picked> {
  // JSON files from Downloads or messengers often come as octet-stream: the content is what is checked
  const res = await File.pickFileAsync({ mimeTypes: ['application/json', 'application/octet-stream', 'text/plain', '*/*'] });
  if (res.canceled) return null;
  try {
    return parseBackup(await res.result.text());
  } catch {
    return { error: 'notBackup' };
  }
}

/** The data as it was before the last restore or import, kept to go back to. */
const snapshotFile = () => new File(Paths.document, 'qrych-before-restore.json');

/** Summary of the snapshot, or null when there is none. */
export function snapshotSummary(): BackupSummary | null {
  const file = snapshotFile();
  if (!file.exists) return null;
  try {
    const parsed = parseBackup(file.textSync());
    return 'summary' in parsed ? parsed.summary : null;
  } catch {
    return null;
  }
}

/** Forgets the snapshot: a reset of the whole app leaves no copy of the data behind. */
export function deleteSnapshot() {
  const file = snapshotFile();
  if (file.exists) file.delete();
}

/** Keeps the current data to go back to: before a restore or an import. */
export function writeSnapshot() {
  const snapshot = snapshotFile();
  const before = backupJson();
  if (snapshot.exists) snapshot.delete();
  snapshot.create();
  snapshot.write(before);
}

/** Replaces all data with the backup; the current data goes to the snapshot first. Throws on failure, data unchanged. */
export function restore(backup: Backup) {
  writeSnapshot();
  restoreBackup(sql, backup, migrationSql);
  applyBackupSettings(backup);
  refreshAfterRestore();
  clearMonthCache();
}

/** Puts back the data from before the last restore or import and forgets the snapshot. */
export function restoreSnapshot() {
  const file = snapshotFile();
  const parsed = parseBackup(file.textSync());
  if (!('backup' in parsed)) throw new Error(parsed.error);
  restoreBackup(sql, parsed.backup, migrationSql);
  applyBackupSettings(parsed.backup);
  refreshAfterRestore();
  clearMonthCache();
  file.delete();
}

// ---------- auto backup into a folder ----------

/** Asks for a folder; true when one was picked (and remembered). */
export async function pickBackupFolder(): Promise<boolean> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    updateSettings({ backupDir: dir.uri, backupDirLost: false, backupFailedAt: null });
    return true;
  } catch {
    // closed without picking
    return false;
  }
}

/** Picks a folder, turns auto backup on and writes the first backup; false when no folder was picked. */
export async function setUpBackupFolder(): Promise<boolean> {
  if (!(await pickBackupFolder())) return false;
  updateSettings({ autoBackup: true });
  backupToFolder();
  return true;
}

/** The folder is gone or its permission was taken back (a reinstall, a removed SD card). */
function folderLost(uri: string) {
  try {
    return !new Directory(uri).exists;
  } catch {
    return true;
  }
}

/**
 * Writes today's backup into the picked folder (replacing today's earlier one) and keeps the last
 * KEEP. A failure never turns auto backup off: today's backup stays due and is tried again when
 * the app next comes to the front; the main screen speaks up when the folder is lost or backups
 * keep failing (lib/backupSchedule.ts → backupAlert).
 */
export function backupToFolder(): boolean {
  const { backupDir } = getSettings();
  if (!backupDir) return false;
  try {
    const dir = new Directory(backupDir);
    const now = toLocalIso(new Date());
    const name = fileName(now);
    for (const f of dir.list()) if (f instanceof File && f.name === name) f.delete();
    const file = dir.createFile(name, 'application/json');
    file.write(backupJson());
    const files = dir.list().filter((f): f is File => f instanceof File);
    const own = ownBackups(files.map((f) => f.name));
    for (const old of own.slice(0, Math.max(0, own.length - KEEP))) files.find((f) => f.name === old)?.delete();
    updateSettings({ lastBackupAt: now, backupDirLost: false, backupFailedAt: null });
    return true;
  } catch {
    updateSettings({ backupDirLost: folderLost(backupDir), backupFailedAt: toLocalIso(new Date()) });
    return false;
  }
}

/** Called when the app opens or comes to the front. */
export function autoBackupIfDue() {
  if (autoBackupDue(getSettings())) backupToFolder();
}
