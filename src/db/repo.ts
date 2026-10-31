import { and, asc, desc, eq, inArray, isNull, like, lt, or } from 'drizzle-orm';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { toLocalIso } from '@/lib/dates';
import { fetchReceiptJson, OfdError, parseQrUrl, parseReceipt, type ParsedItem } from '@/lib/ofd';

import { db } from './client';
import {
  categories,
  categoryRules,
  type Item,
  items,
  type Kind,
  merchants,
  type Transaction,
  transactions,
} from './schema';

// ---------- categories ----------

export const listCategories = () =>
  db.select().from(categories).where(eq(categories.archived, false)).orderBy(asc(categories.sortOrder)).all();

// ---------- auto-categorization ----------

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

function ruleKeys(item: Pick<Item, 'ntin' | 'nameRaw'>): string[] {
  const keys: string[] = [];
  if (item.ntin) keys.push(`ntin:${item.ntin}`);
  if (item.nameRaw) keys.push(`name:${normalize(item.nameRaw)}`);
  return keys;
}

function guessCategory(item: ParsedItem, rules: Map<string, number>): number | null {
  for (const key of ruleKeys(item)) {
    const id = rules.get(key);
    if (id) return id;
  }
  return null;
}

function loadRules() {
  return new Map(db.select().from(categoryRules).all().map((r) => [r.key, r.categoryId]));
}

// ---------- receipts from QR ----------

export type ScanResult =
  | { status: 'saved'; id: number }
  | { status: 'duplicate'; id: number }
  | { status: 'pending'; id: number; error: string };

/** Throws OfdError for QR codes that are not supported receipts. */
export async function addReceiptFromQr(raw: string): Promise<ScanResult> {
  const q = parseQrUrl(raw);
  const existing = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.kkmId, q.kkmId), eq(transactions.fiscalId, q.fiscalId)))
    .get();
  if (existing) return { status: 'duplicate', id: existing.id };

  // Saved right away: the purchase is recorded even if OFD has no data yet.
  const { id } = db
    .insert(transactions)
    .values({
      kind: 'expense',
      source: 'qr',
      status: 'pending',
      occurredAt: q.occurredAt,
      total: q.total,
      qrUrl: q.url,
      kkmId: q.kkmId,
      fiscalId: q.fiscalId,
    })
    .returning({ id: transactions.id })
    .get();

  const res = await resolveReceipt(id);
  return res.ok ? { status: 'saved', id } : { status: 'pending', id, error: res.error };
}

/** Fetches receipt details from OFD and fills the transaction. */
export async function resolveReceipt(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!tx?.qrUrl) return { ok: false, error: 'Нет ссылки из QR' };

  const q = parseQrUrl(tx.qrUrl);
  let json: any;
  let parsed;
  try {
    json = await fetchReceiptJson(q);
    parsed = parseReceipt(json, q);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const retryable = !(e instanceof OfdError) || e.retryable;
    db.update(transactions)
      .set({
        status: retryable ? 'pending' : 'error',
        lastError: error,
        attempts: tx.attempts + 1,
        lastAttemptAt: toLocalIso(new Date()),
      })
      .where(eq(transactions.id, id))
      .run();
    return { ok: false, error };
  }

  // base64 protobuf duplicates of the same data, ~2x the size
  delete json?.ticket?.payload;
  delete json?.ticket?.requestPayload;

  const rules = loadRules();
  const alias = parsed.storeBin
    ? db.select().from(merchants).where(eq(merchants.bin, parsed.storeBin)).get()
    : undefined;

  db.transaction((t) => {
    t.delete(items).where(eq(items.transactionId, id)).run();
    parsed.items.forEach((it, position) =>
      t.insert(items).values({ ...it, transactionId: id, position, categoryId: guessCategory(it, rules) }).run(),
    );
    t.update(transactions)
      .set({
        status: 'ok',
        occurredAt: parsed.occurredAt || tx.occurredAt,
        total: parsed.total,
        storeName: alias?.name ?? parsed.storeName,
        storeBin: parsed.storeBin,
        storeAddress: parsed.storeAddress,
        rawJson: JSON.stringify(json),
        lastError: parsed.mismatch ? 'Сумма позиций не совпадает с итогом чека' : null,
        attempts: tx.attempts + 1,
        lastAttemptAt: toLocalIso(new Date()),
      })
      .where(eq(transactions.id, id))
      .run();
  });
  return { ok: true };
}

/** Re-checks receipts OFD did not have yet. Called on app start / list focus. */
export async function retryPendingReceipts(minIntervalMinutes = 10) {
  const threshold = toLocalIso(new Date(Date.now() - minIntervalMinutes * 60_000));
  const pending = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.status, 'pending'),
        or(isNull(transactions.lastAttemptAt), lt(transactions.lastAttemptAt, threshold)),
      ),
    )
    .all();
  for (const { id } of pending) await resolveReceipt(id);
}

// ---------- manual entries ----------

export type ManualInput = {
  kind: Kind;
  amount: number;
  categoryId: number;
  note: string | null;
  occurredAt: string;
};

export function saveManual(input: ManualInput, id?: number): number {
  const note = input.note?.trim() || null;
  const category = db.select().from(categories).where(eq(categories.id, input.categoryId)).get();
  const itemName = note ?? category?.name ?? 'Без названия';

  return db.transaction((t) => {
    const values = { kind: input.kind, total: input.amount, note, occurredAt: input.occurredAt };
    const txId = id
      ? (t.update(transactions).set(values).where(eq(transactions.id, id)).run(), id)
      : t
          .insert(transactions)
          .values({ ...values, source: 'manual' })
          .returning({ id: transactions.id })
          .get().id;
    t.delete(items).where(eq(items.transactionId, txId)).run();
    t.insert(items)
      .values({
        transactionId: txId,
        name: itemName,
        price: input.amount,
        sum: input.amount,
        categoryId: input.categoryId,
      })
      .run();
    return txId;
  });
}

// ---------- editing ----------

/** Sets an item's category and remembers it for the same product in future receipts. */
export function setItemCategory(itemId: number, categoryId: number) {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item) return;
  db.transaction((t) => {
    t.update(items).set({ categoryId }).where(eq(items.id, itemId)).run();
    learn(t, item, categoryId);
  });
}

/** Puts every item of a receipt into one category (pharmacy, cafe...). */
export function setTransactionCategory(txId: number, categoryId: number) {
  const list = db.select().from(items).where(eq(items.transactionId, txId)).all();
  db.transaction((t) => {
    t.update(items).set({ categoryId }).where(eq(items.transactionId, txId)).run();
    list.forEach((it) => learn(t, it, categoryId));
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function learn(t: Tx, item: Item, categoryId: number) {
  const keys = ruleKeys(item);
  if (!keys.length) return; // manual entries have no product identity
  const now = toLocalIso(new Date());
  for (const key of keys) {
    t.insert(categoryRules)
      .values({ key, categoryId, updatedAt: now })
      .onConflictDoUpdate({ target: categoryRules.key, set: { categoryId, updatedAt: now } })
      .run();
  }
  // same product already sitting uncategorized in other receipts
  const sameProduct = item.ntin ? eq(items.ntin, item.ntin) : eq(items.nameRaw, item.nameRaw!);
  t.update(items).set({ categoryId }).where(and(isNull(items.categoryId), sameProduct)).run();
}

export function renameMerchant(bin: string, name: string) {
  const clean = name.trim();
  if (!clean) return;
  db.transaction((t) => {
    t.insert(merchants)
      .values({ bin, name: clean })
      .onConflictDoUpdate({ target: merchants.bin, set: { name: clean } })
      .run();
    t.update(transactions).set({ storeName: clean }).where(eq(transactions.storeBin, bin)).run();
  });
}

export const deleteTransaction = (id: number) => db.delete(transactions).where(eq(transactions.id, id)).run();

/** Wipes everything except categories: transactions, items, learned rules, store names. */
export function clearAllData() {
  db.transaction((t) => {
    t.delete(items).run();
    t.delete(transactions).run();
    t.delete(categoryRules).run();
    t.delete(merchants).run();
  });
}

// ---------- reads ----------

export const getTransaction = (id: number) =>
  db.select().from(transactions).where(eq(transactions.id, id)).get();

export const getItems = (txId: number) =>
  db.select().from(items).where(eq(items.transactionId, txId)).orderBy(asc(items.position)).all();

export const listMonthTransactions = (month: string): Transaction[] =>
  db
    .select()
    .from(transactions)
    .where(like(transactions.occurredAt, `${month}%`))
    .orderBy(desc(transactions.occurredAt), desc(transactions.id))
    .all();

/** Item sums of a month with their transaction kind, for lists and stats. */
export const listMonthItemSums = (month: string) =>
  db
    .select({
      transactionId: items.transactionId,
      categoryId: items.categoryId,
      sum: items.sum,
      kind: transactions.kind,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(like(transactions.occurredAt, `${month}%`), eq(transactions.status, 'ok')))
    .all();

export const getItemsByIds = (ids: number[]) =>
  ids.length ? db.select().from(items).where(inArray(items.id, ids)).all() : [];

// ---------- backup ----------

export async function exportBackup() {
  const dump = {
    app: 'qrych',
    version: 1,
    exportedAt: toLocalIso(new Date()),
    categories: db.select().from(categories).all(),
    transactions: db.select().from(transactions).all(),
    items: db.select().from(items).all(),
    categoryRules: db.select().from(categoryRules).all(),
    merchants: db.select().from(merchants).all(),
  };
  const file = new File(Paths.cache, `qrych-backup-${dump.exportedAt.slice(0, 10)}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(dump));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Бэкап Кьюарыча' });
}
