import { describe, expect, it } from 'vitest';

import { autoBackupDue, backupFileName, folderLabel, ownBackups } from './backupSchedule';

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
