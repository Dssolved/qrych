// Money Manager import in the app: pick the .mmbak (an SQLite database), read it, summarize, write.
import { File, Paths } from 'expo-file-system';
import { openDatabaseSync } from 'expo-sqlite';

import { type MmCategory, type MmOperation, type MmSummary, type MmTransaction, parseMm } from '@/lib/mmImport';

import { sql, writeSnapshot } from './backupFiles';
import { clearMonthCache } from './monthCache';
import { syncAllGroups } from './repo';
import { countMmImported, deleteMmImport, importedMmIds, writeMmImport } from './mmWrite';

export type MmPicked = { transactions: MmTransaction[]; summary: MmSummary } | { error: 'notMm' } | null;

const COPY = 'mm-import.sqlite';

/** Reads the categories and operations of a Money Manager database file. */
async function readMm(file: File): Promise<{ categories: MmCategory[]; operations: MmOperation[] } | null> {
  // a copy in the cache: the picked file may be a content:// URI SQLite cannot open
  const copy = new File(Paths.cache, COPY);
  if (copy.exists) copy.delete();
  // copy() is asynchronous: opening the copy before it finishes reads an empty database
  await file.copy(copy);
  const mm = openDatabaseSync(COPY, undefined, Paths.cache.uri);
  try {
    const tables = new Set(mm.getAllSync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name));
    if (!tables.has('INOUTCOME') || !tables.has('ZCATEGORY')) {
      if (__DEV__) console.warn('[mm] no Money Manager tables', [...tables], file.uri, file.size);
      return null;
    }
    const categories = mm.getAllSync<MmCategory>(
      'SELECT uid, NAME AS name, TYPE AS type, pUid, C_IS_DEL AS isDel FROM ZCATEGORY',
    );
    const operations = mm.getAllSync<MmOperation>(
      `SELECT uid, WDATE AS wdate, ZDATE AS zdate, DO_TYPE AS doType, AMOUNT_ACCOUNT AS amount, ZMONEY AS zmoney,
        ZCONTENT AS note, ctgUid, currencyUid, IS_DEL AS isDel FROM INOUTCOME`,
    );
    return { categories, operations };
  } finally {
    mm.closeSync();
    copy.delete();
  }
}

/** Lets the user pick the .mmbak and prepares the import; null when the picker was closed. */
export async function pickMm(): Promise<MmPicked> {
  const res = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (res.canceled) return null;
  try {
    const data = await readMm(res.result);
    if (!data) return { error: 'notMm' };
    return parseMm(data.categories, data.operations, importedMmIds(sql));
  } catch (e) {
    if (__DEV__) console.warn('[mm] import failed', e);
    return { error: 'notMm' };
  }
}

/** Writes the import after a snapshot of the current data (to go back to). Returns how many went in. */
export function applyMm(transactions: MmTransaction[]): number {
  writeSnapshot();
  const added = writeMmImport(sql, transactions);
  clearMonthCache();
  return added;
}

export const countImportedMm = () => countMmImported(sql);

/** Removes everything imported from MM after a snapshot (to go back to); manual entries and receipts stay. */
export function removeImportedMm() {
  writeSnapshot();
  deleteMmImport(sql);
  syncAllGroups();
  clearMonthCache();
}
