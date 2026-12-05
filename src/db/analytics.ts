// Reads by month and period: the main list's month and the Stats tab's aggregates. Every range is
// `occurred_at >= start AND occurred_at < end` on local "YYYY-MM-DD…" strings, so SQLite searches
// transactions_occurred_at_idx instead of scanning the table (a LIKE 'YYYY-MM%' prefix cannot use
// the index: SQLite's LIKE is case-insensitive by default). analytics.test.ts checks the plans.
// Aggregates for the Stats tab. Category breakdowns are summed over items (not transactions),
// so a receipt split across categories counts in each of them. Totals are summed over what was
// paid (transactions.total), like the list: items by weight carry tiyn the receipt total rounds off,
// and a receipt OFD has not given yet already has its total from the QR but no items.
import { and, desc, eq, gte, inArray, isNotNull, isNull, like, lt, lte, ne, or, sql } from 'drizzle-orm';

import { COUNTED_ERROR_PREFIXES } from '@/lib/counted';
import type { Period } from '@/lib/period';
import type { ProductType } from '@/lib/productTypes';

import { db } from './client';
import { items, type Kind, type Transaction, transactions } from './schema';

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-11" → the half-open day range ["2026-11-01", "2026-12-01") */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
  return { start: `${month}-01`, end: `${next}-01` };
}

/**
 * What an item was paid: its shelf sum and its share of the receipt's discounts, markups and rounding
 * (lib/adjust.ts). Every sum by category, tag, place or product reads this, so they add up to the totals.
 */
export const itemPaid = sql<number>`(${items.sum} + ${items.adjust})`;

const inMonth = (month: string) => {
  const { start, end } = monthRange(month);
  return and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end));
};

/** The month's transactions for the main list, newest first. */
export const listMonthTransactions = (month: string): Transaction[] =>
  db
    .select()
    .from(transactions)
    // the operations of a group show as the group; the "+" keeps SQLite on the date index
    .where(and(inMonth(month), sql`+${transactions.parentId} IS NULL`))
    .orderBy(desc(transactions.occurredAt), desc(transactions.id))
    .all();

/** Item sums of a month's loaded transactions, for the list's category lines; a group gets its operations'. */
export const listMonthItemSums = (month: string) =>
  db
    .select({
      transactionId: sql<number>`coalesce(${transactions.parentId}, ${transactions.id})`,
      categoryId: items.categoryId,
      sum: itemPaid,
      kind: transactions.kind,
      tags: items.tags,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inMonth(month), eq(transactions.status, 'ok')))
    .all();

/** null = items without a category */
const inCategories = (ids: number[] | null) => (ids === null ? isNull(items.categoryId) : inArray(items.categoryId, ids));

const inPeriod = (p: Period) =>
  and(gte(transactions.occurredAt, p.start), lt(transactions.occurredAt, p.end), eq(transactions.status, 'ok'));

/** A failed receipt that still counts (lib/counted.ts): its amount from the QR is real. */
const countedError = and(eq(transactions.status, 'error'), or(...COUNTED_ERROR_PREFIXES.map((p) => like(transactions.lastError, `${p}%`))));

/**
 * Loaded receipts and manual entries, receipts still waiting for OFD and receipts that did not load but
 * whose amount is known (lib/counted.ts — the list reads the same rule); a group counts through its operations.
 */
export const counted = and(or(inArray(transactions.status, ['ok', 'pending']), countedError), ne(transactions.source, 'group'));

export function categorySums(p: Period, kind: Kind) {
  return db
    .select({ categoryId: items.categoryId, sum: sql<number>`sum(${itemPaid})` })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind)))
    .groupBy(items.categoryId)
    .all();
}

/**
 * Counted receipts without items: waiting for OFD, or from an OFD that is not supported yet. One "waiting
 * for the receipt" slice next to the categories, so the slices add up to the period's total.
 */
export function pendingTotal(p: Period, kind: Kind): number {
  const row = db
    .select({ total: sql<number>`coalesce(sum(${transactions.total}), 0)` })
    .from(transactions)
    .where(
      and(
        gte(transactions.occurredAt, p.start),
        lt(transactions.occurredAt, p.end),
        or(eq(transactions.status, 'pending'), countedError),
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

/**
 * Products bought most often (receipts only): same ntin, or the same raw name without one. times: purchases (receipts),
 * not receipt lines — three alike on one line are one purchase, one product on two lines too; its category is the one of
 * the latest purchase (SQLite takes the other columns from the row of max()).
 */
export function topProducts(p: Period, limit = 5) {
  const key = sql`coalesce(${items.ntin}, ${items.nameRaw}, ${items.name})`;
  return db
    .select({
      last: sql<string>`max(${transactions.occurredAt})`,
      key: sql<string>`max(${key})`,
      name: items.name,
      categoryId: items.categoryId,
      times: sql<number>`count(distinct ${items.transactionId})`,
      sum: sql<number>`sum(${itemPaid})`,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, 'expense'), eq(transactions.source, 'qr')))
    .groupBy(key)
    .orderBy(desc(sql`count(distinct ${items.transactionId})`), desc(sql`sum(${itemPaid})`))
    .limit(limit)
    .all();
}

/** What was bought in some categories by product type (null = no type: manual entries, imports), biggest first. */
export function typeSums(p: Period, categoryIds: number[] | null, kind: Kind) {
  if (categoryIds?.length === 0) return [];
  return db
    .select({ type: items.type, sum: sql<number>`sum(${itemPaid})`, times: sql<number>`count(*)` })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind), inCategories(categoryIds)))
    .groupBy(items.type)
    .orderBy(desc(sql`sum(${itemPaid})`))
    .all();
}

/** The products of one type bought most often in some categories: same NTIN, or the same raw line without one. */
export function typeProducts(p: Period, categoryIds: number[] | null, kind: Kind, type: ProductType, limit = 5) {
  if (categoryIds?.length === 0) return [];
  const key = sql`coalesce(${items.ntin}, ${items.nameRaw}, ${items.name})`;
  return db
    .select({
      name: sql<string>`max(${items.name})`,
      times: sql<number>`count(*)`,
      sum: sql<number>`sum(${itemPaid})`,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind), inCategories(categoryIds), eq(items.type, type)))
    .groupBy(key)
    .orderBy(desc(sql`count(*)`), desc(sql`sum(${itemPaid})`))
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
      sum: itemPaid,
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

// ---------- stats: usual level, fixed vs everyday, long periods ----------

/** Unit of a breakdown over time: a month ("YYYY-MM") or a day ("YYYY-MM-DD", for weeks). */
export type Unit = 'month' | 'day';
const unitOf = (unit: Unit) => sql<string>`substr(${transactions.occurredAt}, 1, ${unit === 'month' ? 7 : 10})`;

/**
 * Only what happened by this day of its month (1–31): «usually by this day» (docs/STATS_USUAL_BY_DAY.md). The day is
 * characters 9–10 of the local date string, with a leading zero, so strings compare right; the date range stays the
 * first condition and the date index is still used.
 */
const byDay = (maxDay: number | undefined) =>
  maxDay === undefined ? undefined : lte(sql`substr(${transactions.occurredAt}, 9, 2)`, String(maxDay).padStart(2, '0'));

/** What was paid per month or day in [start, end): the same totals as periodTotal, by unit; maxDay: by that day of each month. */
export function unitTotals(start: string, end: string, kind: Kind, unit: Unit, maxDay?: number) {
  const u = unitOf(unit);
  return db
    .select({ unit: u, sum: sql<number>`sum(${transactions.total})` })
    .from(transactions)
    .where(and(gte(transactions.occurredAt, start), lt(transactions.occurredAt, end), counted, eq(transactions.kind, kind), byDay(maxDay)))
    .groupBy(u)
    .all();
}

/**
 * Item sums per month or day and category in [start, end), optionally only for some categories:
 * the usual level of each category and the fixed part of every month come from these rows.
 */
export function unitCategorySums(start: string, end: string, kind: Kind, unit: Unit, categoryIds?: number[] | null, maxDay?: number) {
  if (categoryIds?.length === 0) return [];
  const u = unitOf(unit);
  return db
    .select({ unit: u, categoryId: items.categoryId, sum: sql<number>`sum(${itemPaid})` })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(
      and(
        gte(transactions.occurredAt, start),
        lt(transactions.occurredAt, end),
        eq(transactions.status, 'ok'),
        eq(transactions.kind, kind),
        categoryIds === undefined ? undefined : inCategories(categoryIds),
        byDay(maxDay),
      ),
    )
    .groupBy(u, items.categoryId)
    .all();
}

/** How many receipts by QR the period has (the stores and products cards stand on them). */
export function receiptCount(p: Period): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(transactions)
    .where(and(inPeriod(p), eq(transactions.kind, 'expense'), eq(transactions.source, 'qr')))
    .get();
  return row?.n ?? 0;
}

/**
 * Day ("YYYY-MM-DD") of the first operation, of the first QR receipt, or of the first operation with a place
 * (receipts, pushes and "Где" of manual entries; the Money Manager history has none); null when there is none.
 */
export function firstDay(source?: 'qr' | 'place'): string | null {
  const only = source === 'qr' ? eq(transactions.source, 'qr') : source === 'place' ? sql`coalesce(${transactions.storeName}, '') <> ''` : undefined;
  const row = db
    .select({ at: transactions.occurredAt })
    .from(transactions)
    .where(only ? and(only, counted) : counted)
    .orderBy(transactions.occurredAt)
    .limit(1)
    .get();
  return row ? row.at.slice(0, 10) : null;
}

/**
 * Where the money went, by place — one place whatever brought it: a receipt's store, a push's shop, "Где" of a
 * manual entry (DECISIONS «Магазин и место — одно»). times: visits; money given back for a purchase is not one.
 */
export function placeSums(p: Period, categoryIds: number[] | null | undefined, kind: Kind, limit = 5) {
  if (categoryIds?.length === 0) return [];
  return db
    .select({
      name: transactions.storeName,
      sum: sql<number>`sum(${itemPaid})`,
      times: sql<number>`count(distinct case when ${transactions.refundOf} is null then ${transactions.id} end)`,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind), categoryIds === undefined ? undefined : inCategories(categoryIds), sql`coalesce(${transactions.storeName}, '') <> ''`))
    .groupBy(transactions.storeName)
    .orderBy(desc(sql`sum(${itemPaid})`))
    .limit(limit)
    .all();
}

/** Adds each operation's biggest category. */
export function withTopCategory<T extends { id: number }>(rows: T[]): (T & { categoryId: number | null })[] {
  if (!rows.length) return [];
  const lines = db
    .select({ transactionId: items.transactionId, categoryId: items.categoryId, sum: itemPaid })
    .from(items)
    .where(inArray(items.transactionId, rows.map((r) => r.id)))
    .all();
  return rows.map((row) => ({
    ...row,
    categoryId: lines.filter((l) => l.transactionId === row.id).sort((a, b) => b.sum - a.sum)[0]?.categoryId ?? null,
  }));
}

/** The largest operations of a period; a group counts through its operations. */
export const biggestOperations = (p: Period, kind: Kind, limit = 5) =>
  withTopCategory(
    db
      .select({
        id: transactions.id,
        source: transactions.source,
        total: transactions.total,
        note: transactions.note,
        storeName: transactions.storeName,
        occurredAt: transactions.occurredAt,
      })
      .from(transactions)
      .where(and(inPeriod(p), eq(transactions.kind, kind), ne(transactions.source, 'group')))
      .orderBy(desc(transactions.total))
      .limit(limit)
      .all(),
  );

// ---------- tags ----------

/** What went on each tag in a period, biggest first. An item with two tags counts in both. */
export function tagSums(p: Period, kind: Kind) {
  const rows = db
    .select({ id: items.transactionId, tags: items.tags, sum: itemPaid })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inPeriod(p), eq(transactions.kind, kind), isNotNull(items.tags)))
    .all();
  const sums = new Map<string, { sum: number; operations: Set<number> }>();
  for (const { id, tags, sum } of rows) {
    for (const tag of tags ?? []) {
      const prev = sums.get(tag) ?? { sum: 0, operations: new Set<number>() };
      sums.set(tag, { sum: prev.sum + sum, operations: prev.operations.add(id) });
    }
  }
  return [...sums].map(([tag, v]) => ({ tag, sum: v.sum, times: v.operations.size })).sort((a, b) => b.sum - a.sum);
}

/**
 * What a slice of spending is made of: the items with a tag, bought at a place (DECISIONS «Магазин и место —
 * одно»), or of one product (its NTIN, else the raw line of the receipt — as «Чаще всего покупаешь» counts it).
 */
export type Slice = { by: 'tag' | 'place' | 'product'; value: string };

/** The key a product is counted under: the same as in topProducts. */
export const productKey = (item: { ntin: string | null; nameRaw: string | null; name: string }) => item.ntin ?? item.nameRaw ?? item.name;

function sliceWhere(slice: Slice) {
  switch (slice.by) {
    case 'tag':
      return sql`EXISTS (SELECT 1 FROM json_each(${items.tags}) WHERE value = ${slice.value})`;
    case 'place':
      return eq(transactions.storeName, slice.value);
    case 'product':
      return sql`coalesce(${items.ntin}, ${items.nameRaw}, ${items.name}) = ${slice.value}`;
  }
}

/** Every item of a slice, the newest first, with how many items its operation has. */
export const sliceItems = (slice: Slice, kind: Kind) =>
  db
    .select({
      itemId: items.id,
      transactionId: items.transactionId,
      name: items.name,
      nameRaw: items.nameRaw,
      ntin: items.ntin,
      sum: itemPaid,
      quantity: items.quantity,
      unit: items.unit,
      price: items.price,
      categoryId: items.categoryId,
      source: transactions.source,
      occurredAt: transactions.occurredAt,
      storeName: transactions.storeName,
      note: transactions.note,
      refundOf: transactions.refundOf,
      itemCount: sql<number>`(SELECT count(*) FROM items i WHERE i.transaction_id = ${items.transactionId})`,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(eq(transactions.kind, kind), eq(transactions.status, 'ok'), sliceWhere(slice)))
    .orderBy(desc(transactions.occurredAt), desc(items.id))
    .all();

export type SliceItem = ReturnType<typeof sliceItems>[number];

/** How many purchases of a product there are (receipts: refunds have no items of their own lines). */
export const productPurchases = (key: string) =>
  db
    .select({ n: sql<number>`count(distinct ${items.transactionId})` })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(eq(transactions.status, 'ok'), isNull(transactions.refundOf), sliceWhere({ by: 'product', value: key })))
    .get()?.n ?? 0;

/** Every item with a tag, the newest first, with how many items its operation has. */
export const taggedItems = (tag: string, kind: Kind) => sliceItems({ by: 'tag', value: tag }, kind);
