// Aggregates for the Stats tab. Category breakdowns are summed over items (not transactions),
// so a receipt split across categories counts in each of them. Totals are summed over what was
// paid (transactions.total), like the list: items by weight carry tiyn the receipt total rounds off,
// and a receipt OFD has not given yet already has its total from the QR but no items.
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';

import type { Period } from '@/lib/period';

import { db } from './client';
import { items, type Kind, transactions } from './schema';

/** null = items without a category */
const inCategories = (ids: number[] | null) => (ids === null ? isNull(items.categoryId) : inArray(items.categoryId, ids));

const inPeriod = (p: Period) =>
  and(gte(transactions.occurredAt, p.start), lt(transactions.occurredAt, p.end), eq(transactions.status, 'ok'));

/** Loaded receipts and manual entries plus receipts still waiting for OFD. */
const counted = inArray(transactions.status, ['ok', 'pending']);

export function categorySums(p: Period, kind: Kind) {
  return db
    .select({ categoryId: items.categoryId, sum: sql<number>`sum(${items.sum})` })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind)))
    .groupBy(items.categoryId)
    .all();
}

/** Receipts OFD has not given yet: one "waiting for the receipt" slice next to the categories. */
export function pendingTotal(p: Period, kind: Kind): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${transactions.total}), 0)` })
    .from(transactions)
    .where(
      and(
        gte(transactions.occurredAt, p.start),
        lt(transactions.occurredAt, p.end),
        eq(transactions.status, 'pending'),
        eq(transactions.kind, kind),
      ),
    )
    .get();
  return row?.total ?? 0;
}

/** What was paid in the period: the same number as the list shows. */
export function periodTotal(p: Period, kind: Kind): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${transactions.total}), 0)` })
    .from(transactions)
    .where(and(gte(transactions.occurredAt, p.start), lt(transactions.occurredAt, p.end), counted, eq(transactions.kind, kind)))
    .get();
  return row?.total ?? 0;
}

/** Totals per month ("YYYY-MM") for the given months, optionally only for some categories (null = uncategorized). */
export function monthlyTotals(months: string[], kind: Kind, categoryIds?: number[] | null) {
  if (!months.length) return [];
  const month = sql<string>`substr(${transactions.occurredAt}, 1, 7)`;
  const range = and(
    gte(transactions.occurredAt, `${months[0]}-01`),
    lt(transactions.occurredAt, `${months.at(-1)}-32`),
    eq(transactions.kind, kind),
  );
  const rows =
    categoryIds === undefined
      ? db
          .select({ month, sum: sql<number>`sum(${transactions.total})` })
          .from(transactions)
          .where(and(range, counted))
          .groupBy(month)
          .all()
      : db
          .select({ month, sum: sql<number>`sum(${items.sum})` })
          .from(items)
          .innerJoin(transactions, eq(items.transactionId, transactions.id))
          .where(and(range, eq(transactions.status, 'ok'), inCategories(categoryIds)))
          .groupBy(month)
          .all();
  const byMonth = new Map(rows.map((r) => [r.month, r.sum]));
  return months.map((m) => ({ month: m, sum: byMonth.get(m) ?? 0 }));
}

/** Where the money went, by store (receipts only; manual entries have no store). */
export function merchantSums(p: Period, limit = 5) {
  const key = sql`coalesce(${transactions.storeBin}, ${transactions.storeName})`;
  return db
    .select({
      name: sql<string>`max(${transactions.storeName})`,
      sum: sql<number>`sum(${transactions.total})`,
      receipts: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(and(inPeriod(p), eq(transactions.kind, 'expense'), eq(transactions.source, 'qr')))
    .groupBy(key)
    .orderBy(desc(sql`sum(${transactions.total})`))
    .limit(limit)
    .all();
}

/** Products bought most often (receipts only): same ntin, or the same raw name without one. */
export function topProducts(p: Period, limit = 5) {
  const key = sql`coalesce(${items.ntin}, ${items.nameRaw}, ${items.name})`;
  return db
    .select({
      name: sql<string>`max(${items.name})`,
      categoryId: sql<number | null>`max(${items.categoryId})`,
      times: sql<number>`count(*)`,
      sum: sql<number>`sum(${items.sum})`,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, 'expense'), eq(transactions.source, 'qr')))
    .groupBy(key)
    .orderBy(desc(sql`count(*)`), desc(sql`sum(${items.sum})`))
    .limit(limit)
    .all();
}

/** Every purchase in some categories (null = uncategorized) within the period, newest first. */
export function categoryPurchases(p: Period, categoryIds: number[] | null, kind: Kind) {
  if (categoryIds?.length === 0) return [];
  return db
    .select({
      itemId: items.id,
      transactionId: items.transactionId,
      name: items.name,
      categoryId: items.categoryId,
      sum: items.sum,
      occurredAt: transactions.occurredAt,
      storeName: transactions.storeName,
      note: transactions.note,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind), inCategories(categoryIds)))
    .orderBy(desc(transactions.occurredAt), desc(items.id))
    .limit(200)
    .all();
}
