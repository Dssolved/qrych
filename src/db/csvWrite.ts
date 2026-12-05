// Reading and writing operations for CSV, through the plain-SQL executor (as backup.ts).
import { COUNTED_ERROR_PREFIXES } from '@/lib/counted';
import { type CsvExportRow, type CsvOperation, type NewCategory, operationSignature } from '@/lib/csvOperations';

import type { Sql } from './backup';
import { deleteImported } from './importWrite';

/** What is already in the database, for a file read twice to add nothing. A group counts through its operations. */
export function existingSignatures(sql: Sql): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of sql.all("SELECT occurred_at AS at, kind, total FROM transactions WHERE source <> 'group'")) {
    const signature = operationSignature(String(r.at), String(r.kind), Number(r.total));
    counts.set(signature, (counts.get(signature) ?? 0) + 1);
  }
  return counts;
}

/** Until the user picks better ones: a new section's icon, which its subcategories take too. */
const NEW_CATEGORY_ICON = '📁';

function insertCategory(sql: Sql, kind: string, parentId: number | null, name: string, icon: string): number {
  const last = sql.all('SELECT max(sort_order) AS v FROM categories WHERE kind = ? AND parent_id IS ?', [kind, parentId])[0]?.v;
  sql.run('INSERT INTO categories (kind, parent_id, name, icon, sort_order, from_import) VALUES (?, ?, ?, ?, ?, 1)', [kind, parentId, name, icon, Number(last ?? -1) + 1]);
  return Number(sql.all('SELECT last_insert_rowid() AS id')[0].id);
}

/** Makes the categories a file needs, each once however many rows name it. */
function categoryMaker(sql: Sql) {
  const made = new Map<string, number>();
  const once = (key: string, make: () => number) => {
    const id = made.get(key) ?? make();
    made.set(key, id);
    return id;
  };
  return ({ kind, parentId, root, sub }: NewCategory): number => {
    const parent = parentId ?? once(`${kind}|${root!.toLowerCase()}`, () => insertCategory(sql, kind, null, root!, NEW_CATEGORY_ICON));
    if (!sub) return parent;
    const icon = String(sql.all('SELECT icon FROM categories WHERE id = ?', [parent])[0]?.icon ?? NEW_CATEGORY_ICON);
    return once(`${kind}|${parent}|${sub.toLowerCase()}`, () => insertCategory(sql, kind, parent, sub, icon));
  };
}

/** Inserts the operations and the categories they need in one transaction. Returns how many went in. */
export function writeCsvImport(sql: Sql, operations: CsvOperation[]): number {
  sql.exec('BEGIN IMMEDIATE');
  try {
    const categoryOf = categoryMaker(sql);
    for (const op of operations) {
      sql.run("INSERT INTO transactions (kind, source, status, occurred_at, total, note, store_name, counterparty, account_id) VALUES (?, 'csv', 'ok', ?, ?, ?, ?, ?, ?)", [
        op.kind,
        op.occurredAt,
        op.total,
        op.note,
        op.store,
        op.counterparty,
        op.accountId,
      ]);
      const txId = Number(sql.all('SELECT last_insert_rowid() AS id')[0].id);
      op.items.forEach((item, position) =>
        sql.run("INSERT INTO items (transaction_id, position, name, price, sum, category_id, category_source, tags, type) VALUES (?, ?, ?, ?, ?, ?, 'import', ?, ?)", [
          txId,
          position,
          item.name,
          item.sum,
          item.sum,
          item.newCategory ? categoryOf(item.newCategory) : item.categoryId,
          item.tags.length ? JSON.stringify(item.tags) : null,
          item.type ?? null,
        ]),
      );
    }
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
  return operations.length;
}

/** Undoes the import: its operations go, and the categories it made unless something else uses them now. */
export function deleteCsvImport(sql: Sql) {
  deleteImported(sql, 'csv');
  // twice: subcategories first, then the sections they left empty
  for (let pass = 0; pass < 2; pass++) {
    sql.exec(`DELETE FROM categories WHERE from_import = 1
      AND id NOT IN (SELECT category_id FROM items WHERE category_id IS NOT NULL)
      AND id NOT IN (SELECT parent_id FROM categories WHERE parent_id IS NOT NULL)`);
  }
}

/**
 * Every loaded item with its operation, oldest first; `nameOf` gives the category and subcategory names.
 * A receipt that counts but has no items yet (waiting for OFD, an OFD not supported yet, an unreadable
 * answer — lib/counted.ts) is one row with its QR total and «ждёт чек»: the file adds up to what the app
 * shows (R16). Read back into the same database it adds nothing: the moment, kind and total are there.
 */
export function readCsvExport(sql: Sql, nameOf: (categoryId: number | null) => { category: string; subcategory: string }): CsvExportRow[] {
  const waitingErrors = COUNTED_ERROR_PREFIXES.map(() => 't.last_error LIKE ?').join(' OR ');
  return sql
    .all(
      `SELECT t.id AS operation, t.occurred_at AS occurredAt, t.kind, i.sum + i.adjust AS sum, i.category_id AS categoryId, t.store_name AS place,
        t.counterparty AS "from", t.note, i.tags, CASE WHEN t.source = 'qr' THEN i.name END AS item, p.title AS "group",
        a.name AS account, 0 AS waiting, i.position
      FROM items i
      JOIN transactions t ON t.id = i.transaction_id
      LEFT JOIN transactions p ON p.id = t.parent_id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.status = 'ok'
      UNION ALL
      SELECT t.id, t.occurred_at, t.kind, t.total, NULL, t.store_name, t.counterparty, t.note, NULL, NULL, p.title, a.name, 1, 0
      FROM transactions t
      LEFT JOIN transactions p ON p.id = t.parent_id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.source <> 'group' AND (t.status = 'pending' OR (t.status = 'error' AND (${waitingErrors})))
        AND NOT EXISTS (SELECT 1 FROM items x WHERE x.transaction_id = t.id)
      ORDER BY occurredAt, operation, position`,
      COUNTED_ERROR_PREFIXES.map((p) => `${p}%`),
    )
    .map(({ waiting, position: _position, ...r }) => ({
      ...(r as Omit<CsvExportRow, 'tags' | 'category' | 'subcategory' | 'waiting'>),
      ...nameOf(r.categoryId as number | null),
      tags: r.tags ? (JSON.parse(String(r.tags)) as string[]) : null,
      waiting: Boolean(waiting),
    }));
}
