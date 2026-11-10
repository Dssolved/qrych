import { describe, expect, it } from 'vitest';

import { autoBackupDue, backupAlert, backupFileName, folderLabel, ownBackups } from './backupSchedule';

describe('auto backup', () => {
  const on = { autoBackup: true, backupDir: 'content://x', lastBackupAt: '2026-11-02T14:05:00' };

  it('runs once a calendar day, only when on and a folder is picked', () => {
    expect(autoBackupDue(on, new Date(2026, 10, 2, 23, 59))).toBe(false);
    // the next morning counts, though 24 h have not passed
    expect(autoBackupDue(on, new Date(2026, 10, 3, 0, 1))).toBe(true);
    expect(autoBackupDue(on, new Date(2026, 10, 3, 14, 5))).toBe(true);
    expect(autoBackupDue({ ...on, lastBackupAt: null })).toBe(true);
    expect(autoBackupDue({ ...on, autoBackup: false }, new Date(2027, 0, 1))).toBe(false);
    expect(autoBackupDue({ ...on, backupDir: null }, new Date(2027, 0, 1))).toBe(false);
  });

  it('only its own files, oldest first', () => {
    expect(backupFileName('2026-11-03T14:05:00')).toBe('qrych-backup-2026-11-03.json');
    expect(ownBackups(['qrych-backup-2026-11-03.json', 'photo.jpg', 'qrych-backup-2026-10-30.json', 'qrych-backup-old.json'])).toEqual([
      'qrych-backup-2026-10-30.json',
      'qrych-backup-2026-11-03.json',
    ]);
  });

  it('shows the folder by its path', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FQRych')).toBe('Documents/QRych');
  });
});

describe('backup alert', () => {
  const ok = {
    autoBackup: true,
    backupDir: 'content://x',
    backupDirLost: false,
    lastBackupAt: '2026-11-02T14:05:00',
    backupFailedAt: null,
  };
  const failed = { ...ok, backupFailedAt: '2026-11-03T09:00:00' };

  it('stays quiet while backups work or a failure is fresh', () => {
    expect(backupAlert(ok, new Date(2026, 10, 20))).toBeNull();
    // failed today, the last good one was yesterday: retried on the next open, nothing shown
    expect(backupAlert(failed, new Date(2026, 10, 3, 9, 0))).toBeNull();
  });

  it('shows failing backups by calendar days since the last good one', () => {
    expect(backupAlert(failed, new Date(2026, 10, 4, 0, 1))).toEqual({ kind: 'failing', days: 2 });
    expect(backupAlert(failed, new Date(2026, 10, 12))).toEqual({ kind: 'failing', days: 10 });
    expect(backupAlert({ ...failed, lastBackupAt: null })).toEqual({ kind: 'failing', days: null });
  });

  it('shows a lost folder at once, even after the old code turned auto backup off', () => {
    expect(backupAlert({ ...ok, backupDirLost: true }, new Date(2026, 10, 2))).toEqual({ kind: 'folderLost' });
    expect(backupAlert({ ...ok, autoBackup: false, backupDirLost: true })).toEqual({ kind: 'folderLost' });
  });

  it('says nothing when auto backup is off or there is no folder', () => {
    expect(backupAlert({ ...failed, autoBackup: false }, new Date(2026, 10, 12))).toBeNull();
    expect(backupAlert({ ...failed, backupDir: null }, new Date(2026, 10, 12))).toBeNull();
  });
});
