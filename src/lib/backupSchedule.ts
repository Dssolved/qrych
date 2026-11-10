// When and where the auto backup writes; pure, so it is tested without the file system.

/** auto backups kept in the folder */
export const KEEP = 14;
const NAME_RE = /^qrych-backup-\d{4}-\d{2}-\d{2}\.json$/;

/** "qrych-backup-2026-11-03.json" for a local "YYYY-MM-DDTHH:mm:ss" */
export const backupFileName = (iso: string) => `qrych-backup-${iso.slice(0, 10)}.json`;

/** The backups this app wrote among a folder's files, oldest first (by the date in the name); other files are never touched. */
export function ownBackups(names: string[]): string[] {
  return names.filter((n) => NAME_RE.test(n)).sort();
}

/**
 * Due when auto backup is on, a folder is picked and there is no backup from today yet: once per
 * calendar day. "24 h since the last one" skipped a day whenever the app was opened earlier in the
 * day than the time of the previous backup.
 */
export function autoBackupDue(s: { autoBackup: boolean; backupDir: string | null; lastBackupAt: string | null }, now = new Date()) {
  if (!s.autoBackup || !s.backupDir) return false;
  if (!s.lastBackupAt) return true;
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return s.lastBackupAt.slice(0, 10) < today;
}

/** A readable name of the picked folder: "Documents/QRych" from a SAF tree URI. */
export function folderLabel(uri: string): string {
  const last = decodeURIComponent(uri.replace(/\/+$/, '').split('/').pop() ?? uri);
  const colon = last.indexOf(':');
  return colon >= 0 && colon < last.length - 1 ? last.slice(colon + 1) : last;
}

/** a failing auto backup is shown once the last good one is this many calendar days old */
export const STALE_DAYS = 2;

/** What the main screen warns about: the folder can't be reached, or backups keep failing. */
export type BackupAlert = { kind: 'folderLost' } | { kind: 'failing'; days: number | null } | null;

type AlertState = {
  autoBackup: boolean;
  backupDir: string | null;
  backupDirLost: boolean;
  lastBackupAt: string | null;
  backupFailedAt: string | null;
};

/** Calendar days from a local "YYYY-MM-DD…" to now (0 the same day). */
function daysSince(iso: string, now: Date) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const then = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - then.getTime()) / 86_400_000);
}

/**
 * A lost folder is shown at once: retrying won't help until it is picked again. A one-off failure
 * is retried on the next open and stays quiet; it is shown only when the last good backup is
 * STALE_DAYS old (or there never was one) and the last attempt failed.
 */
export function backupAlert(s: AlertState, now = new Date()): BackupAlert {
  if (!s.backupDir) return null;
  if (s.backupDirLost) return { kind: 'folderLost' };
  if (!s.autoBackup || !s.backupFailedAt) return null;
  if (!s.lastBackupAt) return { kind: 'failing', days: null };
  const days = daysSince(s.lastBackupAt, now);
  return days >= STALE_DAYS ? { kind: 'failing', days } : null;
}
