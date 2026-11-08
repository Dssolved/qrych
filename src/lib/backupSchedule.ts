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
