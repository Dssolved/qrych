// The Inbox: Kaspi pushes that say something about money, waiting for the user's word (DECISIONS
// «Пуши Kaspi: Входящие, всё с подтверждением»). Nothing is written without a press: a purchase is
// recorded with the category the user confirms, a transfer becomes income or money given back for a
// purchase, a cancel takes a purchase back. Every step can be undone.
import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';

import { paidOf, spread } from '@/lib/adjust';
import { toLocalIso } from '@/lib/dates';
import { type KaspiPush, parseKaspiPush } from '@/lib/kaspiPush';

import { db } from './client';
import { bankNotifications, categories, categoryRules, items, transactions, type TxSource } from './schema';

export type InboxEntry = {
  id: number;
  postedAt: string;
  push: Exclude<KaspiPush, { kind: 'ignored' }>;
  /** the notification's own title («Kaspi Gold», «Kaspi Депозит»): what an unknown one is called */
  title: string | null;
  /** the category picked for the same shop or sender last time */
  suggested: number | null;
};

/** What waits in the Inbox, newest first. Pushes that say nothing about money never show. */
export function inboxEntries(): InboxEntry[] {
  const rows = db
    .select()
    .from(bankNotifications)
    .where(eq(bankNotifications.state, 'new'))
    .orderBy(desc(bankNotifications.postedAt), desc(bankNotifications.id))
    .all();
  const out: InboxEntry[] = [];
  for (const row of rows) {
    const push = parseKaspiPush(row.title, row.text);
    if (push.kind === 'ignored') continue;
    out.push({ id: row.id, postedAt: row.postedAt, push, title: row.title, suggested: suggestedCategory(push) });
  }
  return out;
}

/** The key a category is remembered under for this push: the shop of a purchase, the sender of a transfer. */
function ruleKey(push: KaspiPush): string | null {
  switch (push.kind) {
    case 'purchase':
      return push.merchant ? `kaspi:${push.merchant.trim().toLowerCase()}` : null;
    case 'transfer':
      return `kaspi-from:${push.from.trim().toLowerCase()}`;
    case 'bank':
      return 'kaspi:bank';
    case 'transit':
      return 'kaspi:onay';
    case 'interest':
      return 'kaspi:interest';
    default:
      return null;
  }
}

function suggestedCategory(push: KaspiPush): number | null {
  const key = ruleKey(push);
  if (!key) return null;
  return db.select({ id: categoryRules.categoryId }).from(categoryRules).where(eq(categoryRules.key, key)).get()?.id ?? null;
}

const pushOf = (id: number) => {
  const row = db.select().from(bankNotifications).where(eq(bankNotifications.id, id)).get();
  if (!row || row.state !== 'new') return null;
  return { row, push: parseKaspiPush(row.title, row.text) };
};

/**
 * Writes a push as an operation: a purchase or a ride as an expense, a transfer or a top-up as income.
 * amount: what the user confirmed (the ride's fare can be changed); kind: for a push of an unknown shape,
 * which the user says. The category is remembered for the same shop or sender. Returns the operation's
 * id, or null if the push is gone or already handled.
 */
export function recordPush(id: number, categoryId: number, opts: { amount?: number; kind?: 'expense' | 'income' } = {}): number | null {
  const found = pushOf(id);
  if (!found || found.push.kind === 'ignored' || found.push.kind === 'cancel') return null;
  const { row, push } = found;
  const kind = opts.kind ?? (push.kind === 'transfer' || push.kind === 'bank' || push.kind === 'interest' ? ('income' as const) : ('expense' as const));
  const sum = opts.amount ?? push.amount;
  const store = push.kind === 'purchase' ? push.merchant || null : push.kind === 'transit' ? 'Onay' : null;
  const counterparty = push.kind === 'transfer' ? push.from : null;
  const note = push.kind === 'purchase' ? push.foreign : push.kind === 'unknown' ? push.text : push.kind === 'interest' ? push.account : null;
  return db.transaction((t) => {
    const txId = t
      .insert(transactions)
      .values({ kind, source: 'kaspi', status: 'ok', occurredAt: row.postedAt, total: sum, note, storeName: store, counterparty })
      .returning({ id: transactions.id })
      .get().id;
    t.insert(items).values({ transactionId: txId, position: 0, name: note ?? '', price: sum, sum, categoryId, categorySource: 'user' }).run();
    t.update(bankNotifications).set({ state: 'done', transactionId: txId }).where(eq(bankNotifications.id, id)).run();
    const key = ruleKey(push);
    if (key) {
      t.insert(categoryRules)
        .values({ key, categoryId })
        .onConflictDoUpdate({ target: categoryRules.key, set: { categoryId, updatedAt: sql`(datetime('now', 'localtime'))` } })
        .run();
    }
    return txId;
  });
}

/** The user said no: the push leaves the Inbox. */
export function skipPush(...ids: number[]) {
  if (ids.length) db.update(bankNotifications).set({ state: 'skipped' }).where(inArray(bankNotifications.id, ids)).run();
}

/** Puts a push back into the Inbox and takes away what it made (an operation, money given back). */
export function undoPush(id: number) {
  db.transaction((t) => {
    const row = t.select().from(bankNotifications).where(eq(bankNotifications.id, id)).get();
    if (!row) return;
    if (row.transactionId != null) t.delete(transactions).where(eq(transactions.id, row.transactionId)).run();
    t.update(bankNotifications).set({ state: 'new', transactionId: null }).where(eq(bankNotifications.id, id)).run();
  });
}

export type PurchaseCandidate = { id: number; source: TxSource; occurredAt: string; total: number; name: string | null; categoryId: number | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (iso: string, days: number) => toLocalIso(new Date(new Date(iso).getTime() - days * DAY_MS));

function purchasesBetween(from: string, to: string) {
  return db
    .select({
      id: transactions.id,
      source: transactions.source,
      occurredAt: transactions.occurredAt,
      total: transactions.total,
      storeName: transactions.storeName,
      note: transactions.note,
      // spelled out: in a one-table select drizzle writes bare column names, and inside the subquery a bare
      // "id" was the item's own id, not the operation's — no category was ever found
      categoryId: sql<number | null>`(SELECT i.category_id FROM items i WHERE i.transaction_id = "transactions"."id" ORDER BY i.position LIMIT 1)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.kind, 'expense'),
        ne(transactions.source, 'group'),
        isNull(transactions.refundOf),
        gte(transactions.occurredAt, from),
        lte(transactions.occurredAt, to),
      ),
    )
    .orderBy(desc(transactions.occurredAt))
    .all();
}

/**
 * Purchases a transfer may be money given back for: of at least its amount, in the two weeks before it,
 * the closest in sum first (a friend paying back a taxi of the same 1 890 ₸ comes first).
 */
export function refundCandidates(amount: number, postedAt: string, limit = 6): PurchaseCandidate[] {
  return purchasesBetween(daysBefore(postedAt, 14), postedAt)
    .filter((p) => p.total >= amount)
    .sort((a, b) => a.total - amount - (b.total - amount) || b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, limit)
    .map((p) => ({ id: p.id, source: p.source, occurredAt: p.occurredAt, total: p.total, name: p.storeName ?? p.note, categoryId: p.categoryId }));
}

/** The purchase a cancel takes back: the same shop and amount in the month before it, the latest. */
export function cancelledPurchase(merchant: string, amount: number, postedAt: string): PurchaseCandidate | null {
  const shop = merchant.trim().toLowerCase();
  const p = purchasesBetween(daysBefore(postedAt, 30), postedAt).find((x) => x.total === amount && (x.storeName ?? '').trim().toLowerCase() === shop);
  return p ? { id: p.id, source: p.source, occurredAt: p.occurredAt, total: p.total, name: p.storeName, categoryId: p.categoryId } : null;
}

/** A purchase still waiting in the Inbox that a cancel undoes: the two can be skipped together. */
export function waitingPurchase(cancelId: number, merchant: string, amount: number): number | null {
  const shop = merchant.trim().toLowerCase();
  const entry = inboxEntries().find((e) => e.id !== cancelId && e.push.kind === 'purchase' && e.push.amount === amount && e.push.merchant.trim().toLowerCase() === shop);
  return entry?.id ?? null;
}

/**
 * Money given back for a purchase — a transfer «за такси» or a cancel: an expense of minus that amount
 * in the purchase's categories, split by what was paid for its items, so the spending shows what was
 * really spent. Linked to the purchase and gone with it.
 */
export function refundPush(id: number, purchaseId: number): number | null {
  const found = pushOf(id);
  if (!found || (found.push.kind !== 'transfer' && found.push.kind !== 'cancel')) return null;
  const { row, push } = found;
  const purchase = db.select().from(transactions).where(eq(transactions.id, purchaseId)).get();
  if (!purchase) return null;
  const lines = db.select().from(items).where(eq(items.transactionId, purchaseId)).orderBy(items.position).all();
  const shares = spread(
    lines.map((x) => paidOf(x)),
    -push.amount,
  );
  return db.transaction((t) => {
    const txId = t
      .insert(transactions)
      .values({
        kind: 'expense',
        source: 'kaspi',
        status: 'ok',
        occurredAt: row.postedAt,
        total: -push.amount,
        storeName: purchase.storeName,
        counterparty: push.kind === 'transfer' ? push.from : null,
        refundOf: purchaseId,
      })
      .returning({ id: transactions.id })
      .get().id;
    lines.forEach((line, position) => {
      if (shares[position] === 0) return;
      t.insert(items)
        .values({ transactionId: txId, position, name: line.name, price: shares[position], sum: shares[position], categoryId: line.categoryId, categorySource: 'user', tags: line.tags })
        .run();
    });
    if (!lines.length) t.insert(items).values({ transactionId: txId, position: 0, name: '', price: -push.amount, sum: -push.amount, categoryId: null }).run();
    t.update(bankNotifications).set({ state: 'done', transactionId: txId }).where(eq(bankNotifications.id, id)).run();
    return txId;
  });
}

/**
 * Writes what needs no question (DECISIONS «Проценты по депозиту — сами»): deposit interest, always
 * income, goes to the category picked for it before or the built-in «Депозит». With neither (the
 * category archived or deleted) it waits in the Inbox like the rest. Returns how many were written.
 */
export function autoRecordPushes(): number {
  const deposit = db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.key, 'income.deposit'), eq(categories.archived, false), eq(categories.deleted, false)))
    .get()?.id;
  let written = 0;
  for (const entry of inboxEntries()) {
    if (entry.push.kind !== 'interest') continue;
    const category = entry.suggested ?? deposit;
    if (category != null && recordPush(entry.id, category) != null) written++;
  }
  return written;
}

/** How many entries wait: the home card's number. */
export const inboxCount = () => inboxEntries().length;
