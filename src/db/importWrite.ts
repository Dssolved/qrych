// What imports share, through the plain-SQL executor (as backup.ts), so it is tested on node:sqlite.
import type { Sql } from './backup';
import type { TxSource } from './schema';

export const countImported = (sql: Sql, source: TxSource) =>
  Number(sql.all('SELECT count(*) AS n FROM transactions WHERE source = ?', [source])[0]?.n ?? 0);

/** Removes everything an import brought in (items go with their transactions); manual entries and receipts stay. */
export function deleteImported(sql: Sql, source: TxSource) {
  sql.exec('BEGIN IMMEDIATE');
  try {
    sql.run('DELETE FROM items WHERE transaction_id IN (SELECT id FROM transactions WHERE source = ?)', [source]);
    sql.run('DELETE FROM transactions WHERE source = ?', [source]);
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
}
