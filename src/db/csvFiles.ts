// Table files in the app: share a CSV export, pick a CSV or an Excel file and prepare its import.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { CategoryIndex } from '@/hooks/useCategories';
import i18n from '@/i18n';
import { type CsvAccount, type CsvCategory, type CsvOperation, type CsvSummary, operationSheet, operationsToCsv, parseOperationRows, parseOperationsCsv } from '@/lib/csvOperations';
import { toLocalIso } from '@/lib/dates';
import { isZip, readXlsx } from '@/lib/xlsx';

import { sql, writeSnapshot } from './backupFiles';
import { deleteCsvImport, existingSignatures, readCsvExport, writeCsvImport } from './csvWrite';
import { countImported } from './importWrite';
import { clearMonthCache } from './monthCache';
import { listCategories, syncAllGroups } from './repo';

export type CsvPicked = { operations: CsvOperation[]; summary: CsvSummary } | { error: 'notCsv' } | null;

/** Every operation as a CSV file, in the current language; opens the share sheet. */
export async function exportCsv(cats: CategoryIndex) {
  const rows = readCsvExport(sql, (id) => {
    const category = id != null ? cats.byId.get(id) : undefined;
    return category?.parentId != null
      ? { category: cats.name(category.parentId), subcategory: cats.name(id) }
      : { category: cats.name(id), subcategory: '' };
  });
  const file = new File(Paths.cache, `qrych-${toLocalIso(new Date()).slice(0, 10)}.csv`);
  if (file.exists) file.delete();
  file.create();
  file.write(operationsToCsv(rows, i18n.language === 'en' ? 'en' : 'ru'));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
}

/** A file may come in either language: a category is found by any of its names. */
function categoriesForImport(): CsvCategory[] {
  const ru = i18n.getFixedT('ru');
  const en = i18n.getFixedT('en');
  return listCategories().map((c) => {
    const key = c.key ? `cat.${c.key.replaceAll('.', '/')}` : null;
    return {
      id: c.id,
      key: c.key,
      kind: c.kind,
      parentId: c.parentId,
      deleted: c.deleted,
      names: [c.name, ...(key ? [ru(key, { defaultValue: c.name }), en(key, { defaultValue: c.name })] : [])],
    };
  });
}

const accountsForImport = (): CsvAccount[] => sql.all('SELECT id, name FROM accounts').map((r) => ({ id: Number(r.id), name: String(r.name) }));

/** Lets the user pick a file and prepares the import; null when the picker was closed. */
export async function pickCsv(): Promise<CsvPicked> {
  const res = await File.pickFileAsync({ mimeTypes: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '*/*'] });
  if (res.canceled) return null;
  try {
    const bytes = await res.result.bytes();
    if (!isZip(bytes)) return parseOperationsCsv(await res.result.text(), categoriesForImport(), existingSignatures(sql), accountsForImport());
    const rows = operationSheet(readXlsx(bytes));
    return rows ? parseOperationRows(rows, categoriesForImport(), existingSignatures(sql), accountsForImport()) : { error: 'notCsv' };
  } catch (e) {
    if (__DEV__) console.warn('[csv] import failed', e);
    return { error: 'notCsv' };
  }
}

/** Writes the import after a snapshot of the current data (to go back to). Returns how many went in. */
export function applyCsv(operations: CsvOperation[]): number {
  writeSnapshot();
  const added = writeCsvImport(sql, operations);
  clearMonthCache();
  return added;
}

export const countImportedCsv = () => countImported(sql, 'csv');

/** Removes everything imported from a file after a snapshot (to go back to); manual entries and receipts stay. */
export function removeImportedCsv() {
  writeSnapshot();
  deleteCsvImport(sql);
  syncAllGroups();
  clearMonthCache();
}
