// Writing the Money Manager import, through the plain-SQL executor (as backup.ts), so it is tested on node:sqlite.
import type { MmTransaction } from '@/lib/mmImport';

import type { Sql } from './backup';
import { countImported, deleteImported } from './importWrite';

/** MM uids already in the database: a second import of the same file skips them. */
export function importedMmIds(sql: Sql): Set<string> {
  return new Set(sql.all("SELECT external_id AS id FROM transactions WHERE source = 'mm' AND external_id IS NOT NULL").map((r) => String(r.id)));
}

export const countMmImported = (sql: Sql) => countImported(sql, 'mm');

/**
 * Inserts the transactions in one transaction: each is one item, like a manual entry, with the
 * category the mapping chose (category_source 'import': the dictionary never re-guesses it).
 * A key missing from this database (a built-in category deleted) falls back to "Other". Returns how many went in.
 */
export function writeMmImport(sql: Sql, txs: MmTransaction[]): number {
  const ids = new Map(sql.all('SELECT id, key FROM categories WHERE key IS NOT NULL AND deleted = 0').map((r) => [String(r.key), Number(r.id)]));
  const already = importedMmIds(sql);
  let added = 0;
  sql.exec('BEGIN IMMEDIATE');
  try {
    for (const tx of txs) {
      if (already.has(tx.externalId)) continue;
      const categoryId = ids.get(tx.categoryKey) ?? ids.get(tx.kind === 'income' ? 'income.other' : 'other') ?? null;
      sql.run(
        "INSERT INTO transactions (kind, source, status, occurred_at, total, note, external_id) VALUES (?, 'mm', 'ok', ?, ?, ?, ?)",
        [tx.kind, tx.occurredAt, tx.total, tx.note, tx.externalId],
      );
      const txId = Number(sql.all('SELECT last_insert_rowid() AS id')[0].id);
      sql.run(
        "INSERT INTO items (transaction_id, position, name, price, sum, category_id, category_source, type) VALUES (?, 0, '', ?, ?, ?, 'import', ?)",
        [txId, tx.total, tx.total, categoryId, tx.type ?? null],
      );
      already.add(tx.externalId);
      added++;
    }
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
  return added;
}

export const deleteMmImport = (sql: Sql) => deleteImported(sql, 'mm');
