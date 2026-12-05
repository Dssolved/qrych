// The rows the search screen looks through (lib/search.ts): every loaded line of every operation, newest
// first, with its operation's fields. Kept in memory and built again when the data changes: a search
// column in SQLite would have to be kept up by every write (receipts, entries, renames, imports), and
// SQLite cannot compare Cyrillic without case anyway (DECISIONS «Поиск»).
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { useMemo } from 'react';

import { useCategories } from '@/hooks/useCategories';
import { buildIndex, type SearchIndex, type SearchRow } from '@/lib/search';

import { db } from './client';
import { items, type Transaction, transactions } from './schema';
import { useDbQuery, useTablesVersion } from './useDbQuery';

/** Loaded receipts, entries and pushes; a group shows through its own operations, a receipt OFD has not given has no lines yet. */
export const searchRows = (): SearchRow[] =>
  db
    .select({
      itemId: items.id,
      transactionId: items.transactionId,
      // lines are never a transfer's: it has none
      kind: sql<'expense' | 'income'>`${transactions.kind}`,
      source: transactions.source,
      occurredAt: transactions.occurredAt,
      storeName: transactions.storeName,
      note: transactions.note,
      counterparty: transactions.counterparty,
      name: items.name,
      nameRaw: items.nameRaw,
      ntin: items.ntin,
      categoryId: items.categoryId,
      tags: items.tags,
      sum: sql<number>`(${items.sum} + ${items.adjust})`,
      quantity: items.quantity,
      unit: items.unit,
      price: items.price,
      total: transactions.total,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(eq(transactions.status, 'ok'))
    .orderBy(desc(transactions.occurredAt), desc(transactions.id), items.position)
    .all();

/** The operations of found lines, whole: the rows of the results are drawn as on the main list. */
export const transactionsByIds = (ids: number[]): Transaction[] =>
  ids.length ? db.select().from(transactions).where(inArray(transactions.id, ids)).all() : [];

/** Every line's category and sum of the given operations: the row's title and category line, as on the main list. */
export const itemSumsOf = (ids: number[]) =>
  ids.length
    ? db
        .select({ transactionId: items.transactionId, categoryId: items.categoryId, sum: sql<number>`(${items.sum} + ${items.adjust})`, tags: items.tags })
        .from(items)
        .where(inArray(items.transactionId, ids))
        .all()
    : [];

const TABLES = ['transactions', 'items'] as const;

/** The index, built after the screen's first frame (ready = false until then) and again when the data or a category name changes. */
export function useSearchIndex(ready: boolean): SearchIndex | null {
  const cats = useCategories();
  const rows = useDbQuery(() => (ready ? searchRows() : null), [...TABLES], String(ready));
  return useMemo(() => (rows ? buildIndex(rows, (id) => cats.fullName(id)) : null), [rows, cats]);
}

/** Changes whenever the lines or operations do: what the screen's results depend on beyond the index. */
export const useSearchVersion = () => useTablesVersion(TABLES);
