import { and, asc, count, countDistinct, desc, eq, gte, inArray, isNotNull, isNull, like, lt, max, ne, or, sql } from 'drizzle-orm';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Storage from 'expo-sqlite/kv-store';

import { adjustOf, paidOf, settleReceipt, settleTotal } from '@/lib/adjust';
import { isKazakhName, nameFromCard } from '@/lib/cardName';
import { cleanItemName, ITEM_NAME_VERSION } from '@/lib/itemName';
import { addOnGuess, isAddOn, type ItemGuess } from '@/lib/itemGuess';
import { toLocalIso } from '@/lib/dates';
import { ackCollected, drainCollected, isTakenPackage } from '@/lib/kaspiNotifications';
import { type NoteUse, unionTags } from '@/lib/notes';
import type { StoreUse } from '@/lib/stores';
import {
  fetchReceiptJson,
  isCertificateFailure,
  needsPage,
  OfdError,
  parseQrUrl,
  type ParsedReceipt,
} from '@/lib/ofd';
import { parseStoredReceipt, parseTtcReceipt, TTC_PROVIDER, ttcReceiptBlock } from '@/lib/ofdTtc';

import { monthRange, withTopCategory } from './analytics';
import { cashAccountId, defaultAccountId } from './accounts';
import { makeGuesser, reguessReceiptItems, typesLeaving, upsertRule } from './autocat';
import { db } from './client';
import { DEFAULT_CATEGORIES } from './defaultCategories';
import { isDuplicatePush, removeDuplicatePushes } from './pushDupes';
import {
  accounts,
  bankNotifications,
  categories,
  categoryRules,
  items,
  type Kind,
  merchants,
  products,
  type Transaction,
  transactions,
} from './schema';

// ---------- categories ----------

/** All categories, archived too: history and stats still show them, pickers filter them out. */
export const listCategories = () =>
  db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.id)).all();

export type CategoryInput = { name: string; icon: string; color?: string | null; fixed?: boolean };

/** Adds a category at the end of its section (or of the top level); a subcategory takes its parent's kind. */
export function createCategory(input: CategoryInput & { kind: Kind; parentId: number | null }): number {
  return db.transaction((t) => {
    const parent = input.parentId != null ? t.select().from(categories).where(eq(categories.id, input.parentId)).get() : undefined;
    const kind = parent?.kind ?? input.kind;
    const siblings = and(
      eq(categories.kind, kind),
      input.parentId != null ? eq(categories.parentId, input.parentId) : isNull(categories.parentId),
    );
    const last = t.select({ v: max(categories.sortOrder) }).from(categories).where(siblings).get()?.v;
    return t
      .insert(categories)
      .values({
        kind,
        parentId: input.parentId,
        name: input.name.trim(),
        icon: input.icon,
        color: input.parentId == null ? (input.color ?? null) : null,
        fixed: !!input.fixed,
        sortOrder: (last ?? -1) + 1,
      })
      .returning({ id: categories.id })
      .get().id;
  });
}

/**
 * name: the new name, or null to go back to the built-in (translated) one.
 * A built-in category keeps its key when renamed, so the keyword dictionary still finds it.
 */
export function updateCategory(id: number, patch: { name?: string | null; icon?: string; color?: string | null; fixed?: boolean }) {
  const set: Partial<typeof categories.$inferInsert> = {};
  if (patch.name === null) set.renamed = false;
  else if (patch.name !== undefined && patch.name.trim()) {
    set.name = patch.name.trim();
    set.renamed = true;
  }
  if (patch.icon !== undefined) set.icon = patch.icon;
  if (patch.color !== undefined) set.color = patch.color;
  if (patch.fixed !== undefined) set.fixed = patch.fixed;
  if (Object.keys(set).length) db.update(categories).set(set).where(eq(categories.id, id)).run();
}

export const setCategoryArchived = (id: number, archived: boolean) =>
  db.update(categories).set({ archived }).where(eq(categories.id, id)).run();

/**
 * A subcategory goes under another section of the same kind, at its end (wave 10). Its purchases stay in it,
 * its types keep going to it; should it go later, they fall to the section it stands in now.
 */
export function moveSubcategory(id: number, parentId: number) {
  db.transaction((t) => {
    const cat = t.select().from(categories).where(eq(categories.id, id)).get();
    const parent = t.select().from(categories).where(eq(categories.id, parentId)).get();
    if (!cat || cat.parentId == null || cat.parentId === parentId || !parent || parent.parentId != null || parent.kind !== cat.kind) return;
    const last = t.select({ v: max(categories.sortOrder) }).from(categories).where(eq(categories.parentId, parentId)).get()?.v;
    t.update(categories).set({ parentId, sortOrder: (last ?? -1) + 1 }).where(eq(categories.id, id)).run();
  });
}

/** Saves a new display order of siblings. */
export function reorderCategories(ids: number[]) {
  db.transaction((t) => {
    ids.forEach((id, i) => t.update(categories).set({ sortOrder: i }).where(eq(categories.id, id)).run());
  });
}

const subcategoryIds = (parentId: number) =>
  db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.parentId, parentId), eq(categories.deleted, false)))
    .all()
    .map((c) => c.id);

/** What deleting a category touches: its subcategories and the operations with items in any of them. */
export function categoryDeleteInfo(id: number) {
  const subs = subcategoryIds(id);
  const operations = db
    .select({ n: countDistinct(items.transactionId) })
    .from(items)
    .where(inArray(items.categoryId, [id, ...subs]))
    .get()?.n ?? 0;
  return { subs: subs.length, operations };
}

/** A category with its subcategories: what deleting or archiving it takes away. */
export const categoryWithSubs = (id: number) => [id, ...subcategoryIds(id)];

/**
 * «Перенести покупки в…» and delete (wave 10): its items, what was learned for it (a product, a type, a store)
 * and the types that went into it by the template all go to `target` — so new purchases land where the old
 * ones were moved (DECISIONS «Своя категория»). Then it is gone for good: nothing uses it any more.
 */
export function moveAndDeleteCategory(id: number, target: number) {
  const ids = categoryWithSubs(id);
  if (ids.includes(target)) return;
  const types = typesLeaving(ids);
  db.transaction((t) => {
    t.update(items).set({ categoryId: target }).where(inArray(items.categoryId, ids)).run();
    t.update(categoryRules).set({ categoryId: target }).where(inArray(categoryRules.categoryId, ids)).run();
    for (const { type } of types) upsertRule(t, `type:${type}`, target);
    removeCategory(t, id, false);
  });
}

/**
 * Deletes a category with its subcategories and learned rules. With `withOperations` their items go too:
 * an operation left with no items is deleted, one with other items only gets smaller.
 * Without it, a category that operations still use stays in the table as `deleted`, so history
 * keeps its name and icon; an unused one is removed for good.
 */
export function deleteCategory(id: number, withOperations = false) {
  db.transaction((t) => removeCategory(t, id, withOperations));
}

function removeCategory(t: Tx, id: number, withOperations: boolean) {
  const subs = subcategoryIds(id);
  const ids = [id, ...subs];
  {
    if (withOperations) {
      const removed = new Map<number, number>();
      const parents = new Set<number>();
      for (const it of t.select({ transactionId: items.transactionId, sum: items.sum, adjust: items.adjust }).from(items).where(inArray(items.categoryId, ids)).all()) {
        removed.set(it.transactionId, (removed.get(it.transactionId) ?? 0) + paidOf(it));
      }
      t.delete(items).where(inArray(items.categoryId, ids)).run();
      for (const [txId, sum] of removed) {
        const parentId = t.select({ parentId: transactions.parentId }).from(transactions).where(eq(transactions.id, txId)).get()?.parentId;
        if (parentId != null) parents.add(parentId);
        const left = t.select({ n: count() }).from(items).where(eq(items.transactionId, txId)).get()?.n ?? 0;
        const tx = t.select({ source: transactions.source, total: transactions.total }).from(transactions).where(eq(transactions.id, txId)).get();
        if (left === 0) t.delete(transactions).where(eq(transactions.id, txId)).run();
        // a receipt: what its other items are paid, rounded to tenge as it was
        else if (tx?.source === 'qr') resettle(t, txId, tx.total % 100 === 0);
        else t.update(transactions).set({ total: sql`max(0, ${transactions.total} - ${sum})` }).where(eq(transactions.id, txId)).run();
      }
      parents.forEach((parentId) => syncGroup(t, parentId));
    }
    const used = new Set(
      t.select({ id: items.categoryId }).from(items).where(inArray(items.categoryId, ids)).all().map((r) => r.id),
    );
    t.delete(categoryRules).where(inArray(categoryRules.categoryId, ids)).run();
    const unusedSubs = subs.filter((sub) => !used.has(sub));
    if (unusedSubs.length) t.delete(categories).where(inArray(categories.id, unusedSubs)).run();
    // a subcategory that stays still points at its section, so the section stays too
    if (used.size === 0) t.delete(categories).where(eq(categories.id, id)).run();
    else t.update(categories).set({ deleted: true }).where(inArray(categories.id, [id, ...subs.filter((sub) => used.has(sub))])).run();
  }
}

const liveSections = (t: Pick<Tx, 'select'>) =>
  t.select({ id: categories.id }).from(categories).where(and(isNull(categories.parentId), eq(categories.deleted, false))).all().map((c) => c.id);

/** How many operations have items in categories that are not deleted yet. */
export const operationsInCategories = () =>
  db
    .select({ n: countDistinct(items.transactionId) })
    .from(items)
    .innerJoin(categories, eq(items.categoryId, categories.id))
    .where(eq(categories.deleted, false))
    .get()?.n ?? 0;

/** Deletes every category and subcategory, as deleteCategory does each. */
export function deleteAllCategories(withOperations: boolean) {
  db.transaction((t) => {
    for (const id of liveSections(t)) removeCategory(t, id, withOperations);
  });
}

/**
 * The built-in categories as on a fresh install: names, icons, colors, order, deleted ones back. The user's own
 * go, except that one operations still use stays as deleted, so history keeps its name.
 */
export function resetCategories() {
  db.transaction((t) => {
    const ids = new Map<string, number>();
    for (const c of t.select({ id: categories.id, key: categories.key }).from(categories).all()) if (c.key) ids.set(c.key, c.id);
    for (const { key, parent, kind, name, icon, color, sortOrder, fixed } of DEFAULT_CATEGORIES) {
      const values = { kind, parentId: parent ? ids.get(parent)! : null, name, icon, color, sortOrder, fixed, renamed: false, archived: false, deleted: false, fromImport: false };
      const id = ids.get(key);
      if (id != null) t.update(categories).set(values).where(eq(categories.id, id)).run();
      else ids.set(key, t.insert(categories).values({ ...values, key }).returning({ id: categories.id }).get().id);
    }
    const builtIn = new Set(DEFAULT_CATEGORIES.map((c) => c.key));
    const own = t.select({ id: categories.id, key: categories.key, parentId: categories.parentId }).from(categories).all().filter((c) => !c.key || !builtIn.has(c.key));
    const ownIds = own.map((c) => c.id);
    if (!ownIds.length) return;
    t.delete(categoryRules).where(inArray(categoryRules.categoryId, ownIds)).run();
    const used = new Set(t.select({ id: items.categoryId }).from(items).where(inArray(items.categoryId, ownIds)).all().map((r) => r.id));
    // a used subcategory still points at its section, so that one stays too
    const kept = new Set(own.filter((c) => used.has(c.id)).flatMap((c) => [c.id, ...(c.parentId != null && ownIds.includes(c.parentId) ? [c.parentId] : [])]));
    const gone = own.filter((c) => !kept.has(c.id));
    for (const c of [...gone.filter((x) => x.parentId != null), ...gone.filter((x) => x.parentId == null)]) t.delete(categories).where(eq(categories.id, c.id)).run();
    if (kept.size) t.update(categories).set({ deleted: true }).where(inArray(categories.id, [...kept])).run();
  });
}

// ---------- auto-categorization: src/db/autocat.ts ----------

export {
  canRemember,
  clearStoreCategory,
  countStoreReceipts,
  categoryTypes,
  clearTypeCategory,
  countTypeClearMoves,
  countTypeMoves,
  isWholeReceipt,
  itemTypeSource,
  listStoreRules,
  reguessProducts,
  reguessReceiptItems,
  setItemCategory,
  setItemType,
  setStoreCategory,
  setTransactionCategory,
  setTypeCategory,
  splitReceiptByItems,
  typeAddresses,
  typeCategoryId,
  typesLeaving,
} from './autocat';
// ---------- receipts from QR ----------

export type ScanResult =
  | { status: 'saved'; id: number }
  | { status: 'duplicate'; id: number }
  | { status: 'pending'; id: number; error: string };

/**
 * Saves a scanned receipt right away from what its QR says (amount, time), before OFD is asked: the purchase
 * is recorded whatever OFD does. Throws OfdError for QR codes that are not supported receipts.
 */
export function saveReceiptFromQr(raw: string): { status: 'duplicate' | 'new'; id: number; needsPage: boolean; unsupported: boolean } {
  const q = parseQrUrl(raw);
  const existing = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.kkmId, q.kkmId), eq(transactions.fiscalId, q.fiscalId)))
    .get();
  if (existing) return { status: 'duplicate', id: existing.id, needsPage: false, unsupported: false };

  // Saved right away: the purchase is recorded even if OFD has no data yet.
  const { id } = db
    .insert(transactions)
    .values({
      kind: 'expense',
      source: 'qr',
      // an OFD the app cannot ask: the amount and time stay, nothing to wait for until the OFD is added
      status: q.supported ? 'pending' : 'error',
      occurredAt: q.occurredAt,
      total: q.total,
      // the default account; a receipt OFD says was paid in cash moves to the cash one (saveParsedReceipt)
      accountId: defaultAccountId('expense'),
      qrUrl: q.url,
      kkmId: q.kkmId,
      fiscalId: q.fiscalId,
      // an OFD that shows the receipt only on its page: it waits for the user to open it
      lastError: !q.supported ? `unsupportedHost|${q.host}` : needsPage(q) ? 'needsPage' : null,
    })
    .returning({ id: transactions.id })
    .get();

  return { status: 'new', id, needsPage: needsPage(q), unsupported: !q.supported };
}

/** Saves a scanned receipt and asks OFD for it (the demo data; the scanner asks OFD itself, see scan.tsx). */
export async function addReceiptFromQr(raw: string): Promise<ScanResult> {
  const saved = saveReceiptFromQr(raw);
  const { id } = saved;
  if (saved.status === 'duplicate') return { status: 'duplicate', id };
  if (saved.needsPage) return { status: 'pending', id, error: 'needsPage' };
  if (saved.unsupported) return { status: 'pending', id, error: 'unsupportedHost' };
  const res = await resolveReceipt(id);
  return res.ok ? { status: 'saved', id } : { status: 'pending', id, error: res.error };
}

/** Fetches receipt details from OFD and fills the transaction. */
export async function resolveReceipt(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!tx?.qrUrl) return { ok: false, error: 'missingQrUrl' };

  const q = parseQrUrl(tx.qrUrl);
  // an OFD the app cannot ask yet: nothing changes, the receipt keeps its amount and time
  if (!q.supported) return { ok: false, error: `unsupportedHost|${q.host}` };
  // nothing to ask in the background: the receipt comes when the user opens its page
  if (needsPage(q)) return { ok: false, error: 'needsPage' };
  // the receipt as it is now, not as it was before the answer: OFD takes seconds, and the user may have laid it out
  // by hand meanwhile — a stale copy put it back to «waiting» and would have overwritten the lines (wave 15)
  const current = () => db.select().from(transactions).where(eq(transactions.id, id)).get();
  const failed = (error: string, retryable: boolean, answer?: unknown) => {
    const now = current();
    if (!now) return { ok: false as const, error };
    db.update(transactions)
      .set({
        // a receipt already entered by hand stays a valid manual entry while OFD keeps failing
        ...(now.source === 'qr' && { status: retryable ? ('pending' as const) : ('error' as const) }),
        lastError: error,
        // an answer the parser could not read is kept: the sample to fix it by, and read again after the fix
        ...(answer !== undefined && { rawJson: JSON.stringify(answer) }),
        attempts: now.attempts + 1,
        lastAttemptAt: toLocalIso(new Date()),
      })
      .where(eq(transactions.id, id))
      .run();
    return { ok: false as const, error };
  };

  // the request and the parsing fail for different reasons: a dropped connection is asked again, a
  // format the parser does not know is not — it used to be stored as «network» and asked forever (R7)
  let json: any;
  try {
    json = await fetchReceiptJson(q);
  } catch (e) {
    if (e instanceof OfdError) return failed(e.stored, e.retryable);
    return failed(`network|${e instanceof Error ? e.message : String(e)}`, true);
  }
  let parsed;
  try {
    parsed = parseStoredReceipt(json, q);
  } catch (e) {
    if (e instanceof OfdError) return failed(e.stored, e.retryable, e.code === 'badFormat' ? json : undefined);
    return failed(`badFormat|${e instanceof Error ? e.message : String(e)}`, false, json);
  }

  const now = current();
  if (!now) return { ok: false, error: 'missingQrUrl' };
  saveParsedReceipt(now, parsed, json);
  return { ok: true };
}

/**
 * Receipts whose OFD answer the parser could not read, read again from the kept answer: after an update
 * that fixed the parser they load by themselves, without asking OFD. Still unreadable — they stay as they
 * are (counted by their QR amount, lib/counted.ts).
 */
export function reparseUnreadReceipts() {
  const rows = db
    .select()
    .from(transactions)
    .where(and(like(transactions.lastError, 'badFormat%'), isNotNull(transactions.rawJson)))
    .all();
  for (const tx of rows) {
    try {
      const json = JSON.parse(tx.rawJson!);
      saveParsedReceipt(tx, parseStoredReceipt(json, { kkmId: tx.kkmId ?? '', fiscalId: tx.fiscalId ?? '' }), json);
    } catch {
      // the parser does not read it yet
    }
  }
}

/**
 * The receipt block of an OFD page the user opened (ofd1.kz, after the «я не робот» check).
 * Returns an error code (see OfdError) when the page shows something else or another receipt.
 */
export function saveReceiptPage(id: number, html: string): { ok: true } | { ok: false; error: string } {
  const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!tx) return { ok: false, error: 'badFormat' };
  const block = ttcReceiptBlock(html);
  let parsed: ParsedReceipt;
  try {
    parsed = parseTtcReceipt(block, { kkmId: tx.kkmId ?? '', fiscalId: tx.fiscalId ?? '' });
  } catch (e) {
    return { ok: false, error: e instanceof OfdError ? e.stored : 'badFormat' };
  }
  // the page is the one of this QR: its fiscal mark is the receipt's
  if (tx.fiscalId && parsed.fiscalId !== tx.fiscalId) return { ok: false, error: 'badFormat' };
  saveParsedReceipt(tx, parsed, { provider: TTC_PROVIDER, html: block });
  return { ok: true };
}

/** A receipt entered by hand from its QR while OFD did not give it (wave 15): its own lines, its QR still asked. */
export const isByHandReceipt = (tx: Pick<Transaction, 'source' | 'qrUrl'>) => tx.source === 'manual' && !!tx.qrUrl;

/**
 * Fills a receipt transaction with parsed OFD data and guessed categories. A receipt entered by hand is not
 * overwritten: OFD's answer is kept beside it and the user is asked (wave 15, holdArrival); `replace` — the user said
 * «Заменить на чек».
 */
export function saveParsedReceipt(tx: Transaction, parsed: ParsedReceipt, json: any, { replace = false } = {}) {
  const id = tx.id;
  // base64 protobuf duplicates of the same data, ~2x the size
  delete json?.ticket?.payload;
  delete json?.ticket?.requestPayload;
  if (!replace && isByHandReceipt(tx)) return holdArrival(tx, json);

  const guess = makeGuesser(parsed.storeBin);
  // paid in cash: from the default account to the cash one, unless someone picked another meanwhile
  const cash = parsed.paidInCash ? cashAccountId() : null;
  const toCash = cash != null && tx.accountId != null && tx.accountId === defaultAccountId('expense');
  const alias = parsed.storeBin
    ? db.select().from(merchants).where(eq(merchants.bin, parsed.storeBin)).get()
    : undefined;

  db.transaction((t) => {
    // a receipt entered by hand meanwhile may have tags: they go on what OFD gives
    const kept = unionTags(t.select({ tags: items.tags }).from(items).where(eq(items.transactionId, id)).all().map((r) => r.tags));
    t.delete(items).where(eq(items.transactionId, id)).run();
    // an add-on line («-Без сиропа») goes where the line above it went
    let above: ItemGuess | null = null;
    parsed.items.forEach((it, position) => {
      const g = isAddOn(it.nameRaw) ? addOnGuess(above) : guess(it);
      above = g;
      t
        .insert(items)
        .values({
          ...it,
          adjust: adjustOf(it.adjustments),
          adjustments: it.adjustments?.length ? it.adjustments : null,
          transactionId: id,
          position,
          ...g,
          tags: kept.length ? kept : null,
        })
        .run();
    });
    t.update(transactions)
      .set({
        // also a receipt entered by hand, once the user chose «Заменить на чек»: OFD's items replace the lines, the note stays
        source: 'qr',
        status: 'ok',
        arrival: null,
        occurredAt: parsed.occurredAt || tx.occurredAt,
        total: parsed.total,
        storeName: alias?.name ?? parsed.storeName,
        storeBin: parsed.storeBin,
        storeAddress: parsed.storeAddress,
        ...(toCash && { accountId: cash }),
        rawJson: JSON.stringify(json),
        lastError: parsed.mismatch ? 'mismatch' : null,
        attempts: tx.attempts + 1,
        lastAttemptAt: toLocalIso(new Date()),
      })
      .where(eq(transactions.id, id))
      .run();
    // a receipt in a group (entered by hand there, its items came later): the group's total follows
    settleInGroup(t, id);
  });
}

/** OFD's answer for a receipt entered by hand: kept, not applied; the user is asked (or already chose to keep theirs). */
function holdArrival(tx: Transaction, json: unknown) {
  db.update(transactions)
    .set({
      rawJson: JSON.stringify(json),
      arrival: tx.arrival ?? 'ask',
      lastError: null,
      attempts: tx.attempts + 1,
      lastAttemptAt: toLocalIso(new Date()),
    })
    .where(eq(transactions.id, tx.id))
    .run();
}

/** The receipt OFD gave for an entry made by hand (arrival set), read from its kept answer; null if there is none. */
export function arrivedReceipt(tx: Pick<Transaction, 'arrival' | 'rawJson' | 'kkmId' | 'fiscalId'>): ParsedReceipt | null {
  if (!tx.arrival || !tx.rawJson) return null;
  try {
    return parseStoredReceipt(JSON.parse(tx.rawJson), { kkmId: tx.kkmId ?? '', fiscalId: tx.fiscalId ?? '' });
  } catch {
    return null;
  }
}

/** «Заменить на чек»: OFD's items take the place of the lines entered by hand, as for any receipt. */
export function replaceWithArrived(id: number) {
  const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
  const parsed = tx && arrivedReceipt(tx);
  if (!tx || !parsed) return;
  saveParsedReceipt(tx, parsed, JSON.parse(tx.rawJson!), { replace: true });
}

/**
 * «Оставить моё»: the lines stay; the answer is kept for a later «Заменить на чек». What the user had no way to
 * enter — the store and its address — comes from the receipt, unless already there.
 */
export function keepByHand(id: number) {
  const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
  const parsed = tx && arrivedReceipt(tx);
  if (!tx || !parsed) return;
  const alias = parsed.storeBin ? db.select().from(merchants).where(eq(merchants.bin, parsed.storeBin)).get() : undefined;
  db.update(transactions)
    .set({
      arrival: 'kept',
      storeName: tx.storeName ?? alias?.name ?? parsed.storeName,
      storeBin: tx.storeBin ?? parsed.storeBin,
      storeAddress: tx.storeAddress ?? parsed.storeAddress,
    })
    .where(eq(transactions.id, id))
    .run();
}

export type ReceiptLine = { categoryId: number; amount: number };

/**
 * A receipt OFD did not give, laid out by hand (wave 15): its lines — a category and a sum each, no names — in place
 * of whatever it had. It stays linked to its QR and is still asked about; what OFD gives later waits for the user's
 * word (saveParsedReceipt). The tags it had go on the lines.
 */
export function saveReceiptByHand(id: number, lines: ReceiptLine[]) {
  db.transaction((t) => {
    const tx = t.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!tx) throw new Error('no receipt');
    const kept = unionTags(t.select({ tags: items.tags }).from(items).where(eq(items.transactionId, id)).all().map((r) => r.tags));
    t.update(transactions)
      .set({
        source: 'manual',
        status: 'ok',
        total: lines.reduce((sum, l) => sum + l.amount, 0),
        // an OFD the app cannot ask yet keeps saying so (requeueNowSupported)
        lastError: tx.lastError?.startsWith('unsupportedHost|') ? tx.lastError : null,
      })
      .where(eq(transactions.id, id))
      .run();
    t.delete(items).where(eq(items.transactionId, id)).run();
    lines.forEach((line, position) =>
      t
        .insert(items)
        .values({
          transactionId: id,
          position,
          name: '',
          price: line.amount,
          sum: line.amount,
          categoryId: line.categoryId,
          categorySource: 'user',
          tags: kept.length ? kept : null,
        })
        .run(),
    );
    settleInGroup(t, id);
  });
}

/**
 * Receipts of an OFD the app could not ask when they were scanned, whose OFD it can ask now (an update added it):
 * their ids, to be checked right away whatever their age. One still waiting goes back to waiting; one entered by hand
 * meanwhile stays a valid manual entry until OFD's items replace it.
 */
export function requeueNowSupported(): number[] {
  const rows = db
    .select({ id: transactions.id, qrUrl: transactions.qrUrl, source: transactions.source })
    .from(transactions)
    .where(like(transactions.lastError, 'unsupportedHost|%'))
    .all()
    .filter((r) => r.qrUrl && isSupportedQr(r.qrUrl));
  for (const r of rows) {
    db.update(transactions)
      .set({ lastError: null, ...(r.source === 'qr' && { status: 'pending' as const }) })
      .where(eq(transactions.id, r.id))
      .run();
  }
  return rows.map((r) => r.id);
}

/**
 * Receipts the phone could not ask because it did not trust the OFD's certificate (oofd's new intermediate,
 * 2026-11-29): their ids, asked at every start whatever their age, until they come. Their checks stopped after
 * AUTO_DAYS / GIVE_UP_DAYS while the fault was the app's, not the OFD's. Older ones were saved as «network».
 */
export function certificateFailedReceipts(): number[] {
  return db
    .select({ id: transactions.id, qrUrl: transactions.qrUrl, lastError: transactions.lastError })
    .from(transactions)
    .where(
      and(
        or(eq(transactions.status, 'pending'), and(eq(transactions.source, 'manual'), isNotNull(transactions.qrUrl), isNull(transactions.arrival))),
        or(like(transactions.lastError, 'certificate|%'), like(transactions.lastError, 'network|%')),
      ),
    )
    .all()
    .filter((r) => r.qrUrl && isSupportedQr(r.qrUrl) && (r.lastError!.startsWith('certificate|') || isCertificateFailure(r.lastError!)))
    .map((r) => r.id);
}

/** The link is a receipt of an OFD the app can ask. */
export function isSupportedQr(url: string): boolean {
  try {
    return parseQrUrl(url).supported;
  } catch {
    return false;
  }
}

/** How receipts' discounts, markups and rounding are read (lib/adjust.ts): a new one settles saved receipts again. */
export const ADJUST_VERSION = 2;

/**
 * Saved receipts made whole by the current parser, once per ADJUST_VERSION: read again from their saved
 * OFD answer (no network). Where the items are still as OFD gave them, they get its named shares; where
 * they were changed (one removed, a price corrected), what differs from the total is split as rounding or
 * an unnamed line. Categories, tags and corrections stay as they are; the total does not change.
 */
export function settleSavedReceipts() {
  if (Storage.getItemSync('adjustVersion') === String(ADJUST_VERSION)) return;
  const rows = db
    .select({ id: transactions.id, rawJson: transactions.rawJson, kkmId: transactions.kkmId, fiscalId: transactions.fiscalId, total: transactions.total, lastError: transactions.lastError })
    .from(transactions)
    .where(and(eq(transactions.source, 'qr'), eq(transactions.status, 'ok')))
    .all();
  db.transaction((t) => {
    for (const tx of rows) {
      const list = t.select().from(items).where(eq(items.transactionId, tx.id)).orderBy(asc(items.position), asc(items.id)).all();
      if (!list.length) continue;
      let parsed: ParsedReceipt | null = null;
      try {
        if (tx.rawJson) parsed = parseStoredReceipt(JSON.parse(tx.rawJson), { kkmId: tx.kkmId ?? '', fiscalId: tx.fiscalId ?? '' });
      } catch {
        // an answer the parser does not read: the difference is still split below
      }
      const asGiven =
        !!parsed &&
        parsed.total === tx.total &&
        parsed.items.length === list.length &&
        parsed.items.every((p, i) => p.nameRaw === list[i].nameRaw && p.sum === list[i].sum);
      const settled = asGiven ? parsed! : settleReceipt(list, [], tx.total);
      settled.items.forEach((s, i) => {
        const adjustments = s.adjustments?.length ? s.adjustments : null;
        if (JSON.stringify(adjustments) === JSON.stringify(list[i].adjustments ?? null)) return;
        t.update(items).set({ adjust: adjustOf(adjustments), adjustments }).where(eq(items.id, list[i].id)).run();
      });
      if (tx.lastError === null || tx.lastError === 'mismatch') {
        const lastError = settled.mismatch ? 'mismatch' : null;
        if (lastError !== tx.lastError) t.update(transactions).set({ lastError }).where(eq(transactions.id, tx.id)).run();
      }
    }
  });
  Storage.setItemSync('adjustVersion', String(ADJUST_VERSION));
}

/**
 * After a restore or «вернуть как было»: the data may come from an older version, so the fixes the app
 * runs once per version are run again on it — names cleaned, items guessed, unreadable receipts read.
 * The version marks stay current through a restore, so without this an old backup kept its old names
 * and guesses until the next dictionary update (R9).
 */
export function refreshAfterRestore() {
  Storage.setItemSync('itemNameVersion', '');
  Storage.setItemSync('dictionaryVersion', '');
  Storage.setItemSync('adjustVersion', '');
  recleanReceiptItemNames();
  reguessReceiptItems();
  settleSavedReceipts();
  reparseUnreadReceipts();
}

/** Names of saved receipt items again from their raw lines, when the cleaning rules changed. */
export function recleanReceiptItemNames() {
  if (Storage.getItemSync('itemNameVersion') === String(ITEM_NAME_VERSION)) return;
  const rows = db.select({ id: items.id, nameRaw: items.nameRaw, name: items.name, brand: items.brand }).from(items).where(isNotNull(items.nameRaw)).all();
  db.transaction((t) => {
    for (const row of rows) {
      const { name, brand } = cleanItemName(row.nameRaw!);
      if (name !== row.name || brand !== row.brand) t.update(items).set({ name, brand }).where(eq(items.id, row.id)).run();
    }
  });
  Storage.setItemSync('itemNameVersion', String(ITEM_NAME_VERSION));
  nameItemsFromCards();
}

/**
 * Items the OFD gave only in Kazakh (Magnum) are shown by the Russian name of their national catalog card, the
 * receipt's size kept (wave 14, lib/cardName.ts). After every catalog run and every new cleaning of the names;
 * an item with a Russian name is not touched, so this is cheap to run again.
 */
export function nameItemsFromCards() {
  const rows = db
    .select({ id: items.id, name: items.name, card: products.name })
    .from(items)
    .innerJoin(products, eq(items.ntin, products.ntin))
    .where(and(eq(products.status, 'found'), isNotNull(products.name)))
    .all();
  db.transaction((t) => {
    for (const row of rows) {
      if (!row.name || !isKazakhName(row.name)) continue;
      const name = nameFromCard(row.name, row.card);
      if (name && name !== row.name) t.update(items).set({ name }).where(eq(items.id, row.id)).run();
    }
  });
}

// ---------- manual entries ----------

export type ManualInput = {
  kind: Kind;
  amount: number;
  categoryId: number;
  note: string | null;
  store: string | null;
  /** who an income came from */
  counterparty: string | null;
  tags: string[];
  occurredAt: string;
  /** the account (wave 11); undefined leaves an edited entry's as it was */
  accountId?: number | null;
};

/** Saves a manual entry: one item in its category (a purchase across categories is a group of operations). */
export function saveManual(input: ManualInput, id?: number): number {
  return db.transaction((t) => {
    const txId = writeManual(t, input, id);
    settleInGroup(t, txId);
    return txId;
  });
}

function writeManual(t: Tx, input: ManualInput, id?: number): number {
  const note = input.note?.trim() || null;
  // a manual item has no product name of its own: screens show its category instead
  const lines = [{ name: note ?? '', sum: input.amount, categoryId: input.categoryId }];

  // an imported entry stays one when edited: "delete imported" and a repeated import still know it
  const before = id ? t.select({ source: transactions.source, lastError: transactions.lastError }).from(transactions).where(eq(transactions.id, id)).get() : undefined;
  const previous = before?.source;
  const values = {
    kind: input.kind,
    total: input.amount,
    note,
    storeName: input.store?.trim() || null,
    counterparty: input.counterparty?.trim() || null,
    occurredAt: input.occurredAt,
    accountId: input.accountId,
    // a receipt OFD never gave, entered by hand, is an ordinary manual entry from now on
    source: previous === 'mm' || previous === 'csv' || previous === 'kaspi' || previous === 'adjust' ? previous : ('manual' as const),
    status: 'ok' as const,
    // a receipt of an OFD the app cannot ask yet keeps saying so: when a version learns it, its items come (requeueNowSupported)
    lastError: before?.lastError?.startsWith('unsupportedHost|') ? before.lastError : null,
  };
  const txId = id
    ? (t.update(transactions).set(values).where(eq(transactions.id, id)).run(), id)
    : t
        .insert(transactions)
        .values(values)
        .returning({ id: transactions.id })
        .get().id;
  t.delete(items).where(eq(items.transactionId, txId)).run();
  lines.forEach((line, position) =>
    t
      .insert(items)
      .values({ transactionId: txId, position, price: line.sum, ...line, categorySource: 'user', tags: input.tags.length ? input.tags : null })
      .run(),
  );
  return txId;
}

// ---------- add screen suggestions ----------

/** Categories picked most often for manual entries of a kind in the last 90 days, most used first. */
export function frequentCategories(kind: Kind, limit: number): number[] {
  const since = new Date();
  since.setDate(since.getDate() - 90);
  return db
    .select({ categoryId: items.categoryId })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(
      and(
        eq(transactions.source, 'manual'),
        eq(transactions.kind, kind),
        isNotNull(items.categoryId),
        gte(transactions.occurredAt, toLocalIso(since).slice(0, 10)),
      ),
    )
    .groupBy(items.categoryId)
    .orderBy(desc(count()), desc(max(transactions.occurredAt)))
    .limit(limit)
    .all()
    .map((r) => r.categoryId!);
}

/** Comments of manual entries with their category, how often and when last used: for suggestions. */
export const noteHistory = (): NoteUse[] =>
  db
    .select({ note: transactions.note, categoryId: items.categoryId, count: count(), last: max(transactions.occurredAt) })
    .from(transactions)
    .innerJoin(items, eq(items.transactionId, transactions.id))
    .where(and(eq(transactions.source, 'manual'), isNotNull(transactions.note), ne(transactions.note, '')))
    .groupBy(transactions.note, items.categoryId)
    .all()
    .map((r) => ({ note: r.note!, categoryId: r.categoryId, count: r.count, last: r.last ?? '' }));

/** Who incomes came from, with their categories: for suggestions on the income's "from" field. */
export const counterpartyUses = (): StoreUse[] =>
  db
    .select({ name: transactions.counterparty, categoryId: items.categoryId, count: countDistinct(transactions.id), last: max(transactions.occurredAt) })
    .from(transactions)
    .innerJoin(items, eq(items.transactionId, transactions.id))
    .where(and(isNotNull(transactions.counterparty), ne(transactions.counterparty, '')))
    .groupBy(transactions.counterparty, items.categoryId)
    .all()
    .map((r) => ({ name: r.name!, categoryId: r.categoryId, count: r.count, last: r.last ?? '' }));

/** Every place wherever it came from: "Где" of manual entries, stores of receipts, places of groups; with the categories bought there. */
export function storeUses(): StoreUse[] {
  const stores = db
    // purchases, not items: a receipt with ten lines is one visit
    .select({ name: transactions.storeName, categoryId: items.categoryId, count: countDistinct(transactions.id), last: max(transactions.occurredAt) })
    .from(transactions)
    .leftJoin(items, eq(items.transactionId, transactions.id))
    .where(and(isNotNull(transactions.storeName), ne(transactions.storeName, '')))
    .groupBy(transactions.storeName, items.categoryId)
    .all()
    .map((r) => ({ name: r.name!, categoryId: r.categoryId, count: r.count, last: r.last ?? '' }));
  const inGroups = db
    .select({ places: transactions.places, last: transactions.occurredAt })
    .from(transactions)
    .where(isNotNull(transactions.places))
    .all()
    .flatMap((r) => (r.places ?? []).map((name) => ({ name, categoryId: null, count: 1, last: r.last })));
  return [...stores, ...inGroups];
}

/** Tags with the categories they go with, in the form of storeUses: suggested the same way. */
export function tagUses(): StoreUse[] {
  const rows = db
    .selectDistinct({ id: items.transactionId, tags: items.tags, last: transactions.occurredAt, categoryId: items.categoryId })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(isNotNull(items.tags))
    .all();
  const uses = new Map<string, StoreUse>();
  for (const { tags, last, categoryId } of rows) {
    for (const name of tags ?? []) {
      const key = `${name}|${categoryId}`;
      const prev = uses.get(key);
      uses.set(key, { name, categoryId, count: (prev?.count ?? 0) + 1, last: prev && prev.last > last ? prev.last : last });
    }
  }
  return [...uses.values()];
}

export type ValueUse = { value: string; count: number; locked?: boolean };

/** Every tag and the number of operations it is on. */
export function tagCounts(): ValueUse[] {
  const operations = new Map<string, Set<number>>();
  for (const { id, tags } of db.select({ id: items.transactionId, tags: items.tags }).from(items).where(isNotNull(items.tags)).all()) {
    for (const tag of tags ?? []) operations.set(tag, (operations.get(tag) ?? new Set()).add(id));
  }
  return [...operations].map(([value, ids]) => ({ value, count: ids.size }));
}

/** The tags of some operations, for a form that starts from them. */
export const operationsTags = (ids: number[]) =>
  ids.length ? unionTags(db.select({ tags: items.tags }).from(items).where(inArray(items.transactionId, ids)).all().map((r) => r.tags)) : [];

/** Every place and the number of operations there. A store from a receipt is locked: it can be renamed, not removed. */
export const placeCounts = (): ValueUse[] =>
  db
    .select({ name: transactions.storeName, count: count(), receipts: sql<number>`sum(${transactions.source} = 'qr')` })
    .from(transactions)
    .where(and(isNotNull(transactions.storeName), ne(transactions.storeName, '')))
    .groupBy(transactions.storeName)
    .all()
    .map((r) => ({ value: r.name!, count: r.count, locked: r.receipts > 0 }));

// ---------- editing ----------

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const saveMerchantName = (t: Tx, bin: string, name: string) =>
  t.insert(merchants).values({ bin, name }).onConflictDoUpdate({ target: merchants.bin, set: { name } }).run();

export function renameMerchant(bin: string, name: string) {
  const clean = name.trim();
  if (!clean) return;
  db.transaction((t) => {
    saveMerchantName(t, bin, clean);
    t.update(transactions).set({ storeName: clean }).where(eq(transactions.storeBin, bin)).run();
  });
}

export const setTransactionNote = (id: number, note: string) =>
  db.update(transactions).set({ note: note.trim() || null }).where(eq(transactions.id, id)).run();

export const setItemTags = (itemId: number, tags: string[]) =>
  db.update(items).set({ tags: tags.length ? tags : null }).where(eq(items.id, itemId)).run();

function retag(t: Tx, operationIds: number[], add: string[], remove: string[]) {
  if (!operationIds.length || (!add.length && !remove.length)) return;
  for (const { id, tags } of t.select({ id: items.id, tags: items.tags }).from(items).where(inArray(items.transactionId, operationIds)).all()) {
    const next = unionTags([(tags ?? []).filter((x) => !remove.includes(x)), add]);
    t.update(items).set({ tags: next.length ? next : null }).where(eq(items.id, id)).run();
  }
}

/** What an open group's form changed on its operations: each item's tags before that, to go back to. */
export type GroupTagsSnapshot = Map<number, { operationId: number; tags: string[] | null }>;

/**
 * Shows a group's tags on its operations right away: every operation in the group has them, one taken out of
 * it goes back to what it had. With no operations given, everything goes back: the group was not saved.
 */
export function applyGroupTags(snapshot: GroupTagsSnapshot, operationIds: number[], add: string[], remove: string[]) {
  db.transaction((t) => {
    if (operationIds.length) {
      for (const { id, operationId, tags } of t.select({ id: items.id, operationId: items.transactionId, tags: items.tags }).from(items).where(inArray(items.transactionId, operationIds)).all()) {
        if (!snapshot.has(id)) snapshot.set(id, { operationId, tags });
      }
    }
    // the tags as they were go to storage before the draft goes into the database: if the app is killed
    // with the group unsaved, the next start puts them back (G1)
    if (operationIds.length && snapshot.size) Storage.setItemSync(GROUP_TAGS_DRAFT, JSON.stringify([...snapshot]));
    for (const [id, { operationId, tags }] of snapshot) {
      const next = operationIds.includes(operationId) ? unionTags([(tags ?? []).filter((x) => !remove.includes(x)), add]) : (tags ?? []);
      t.update(items).set({ tags: next.length ? next : null }).where(eq(items.id, id)).run();
    }
  });
  // everything went back: nothing left to restore
  if (!operationIds.length) forgetGroupTagsDraft();
}

const GROUP_TAGS_DRAFT = 'groupTagsDraft';

/** The group was saved: its tags are the operations' own now, nothing to put back. */
export const forgetGroupTagsDraft = () => Storage.setItemSync(GROUP_TAGS_DRAFT, '');

/** At start: a group's draft tags left on its operations by an app killed before saving go back off. */
export function restoreGroupTagsDraft() {
  const stored = Storage.getItemSync(GROUP_TAGS_DRAFT);
  if (!stored) return;
  try {
    const entries = JSON.parse(stored) as [number, { operationId: number; tags: string[] | null }][];
    applyGroupTags(new Map(entries), [], [], []);
  } catch {
    forgetGroupTagsDraft();
  }
}

/** Puts tags on every item of an operation and takes others off. */
export const retagOperation = (id: number, add: string[], remove: string[]) => db.transaction((t) => retag(t, [id], add, remove));

export function setTransactionDate(id: number, occurredAt: string) {
  db.transaction((t) => {
    t.update(transactions).set({ occurredAt }).where(eq(transactions.id, id)).run();
    settleInGroup(t, id);
  });
}

/**
 * A receipt's total after its items changed: what they are paid (lib/adjust.ts); a total that was whole tenge
 * stays whole, the difference going as rounding to the largest item.
 */
function resettle(t: Tx, txId: number, wasWhole: boolean) {
  const list = t.select({ id: items.id, sum: items.sum, adjust: items.adjust, adjustments: items.adjustments }).from(items).where(eq(items.transactionId, txId)).all();
  const { total, fix } = settleTotal(list, wasWhole);
  if (fix) {
    const adjustments = fix.adjustments.length ? fix.adjustments : null;
    t.update(items).set({ adjustments, adjust: adjustOf(adjustments) }).where(eq(items.id, list[fix.index].id)).run();
  }
  t.update(transactions).set({ total }).where(eq(transactions.id, txId)).run();
}

/**
 * A new shelf sum for one item of a receipt (the line, all its quantity): the price per unit follows it, its share
 * of the receipt's discounts and markups stays, the total is what the items are paid — whole tenge if it was.
 * With a new quantity (one of two bought for someone else) its share scales with the quantity.
 */
export function setItemSum(itemId: number, sum: number, quantity?: number) {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item || sum < 0) return;
  const qty = quantity != null && quantity > 0 ? quantity : item.quantity;
  if (sum === item.sum && qty === item.quantity) return;
  const tx = getTransaction(item.transactionId);
  db.transaction((t) => {
    const price = qty > 0 ? Math.round(sum / qty) : sum;
    // fewer pieces kept (the rest bought for someone else): the discounts and markups shrink with them
    const ratio = item.quantity > 0 ? qty / item.quantity : 1;
    const adjustments = ratio === 1 || !item.adjustments ? item.adjustments : item.adjustments.map((a) => ({ ...a, sum: Math.round(a.sum * ratio) }));
    t.update(items).set({ sum, price, quantity: qty, adjustments, adjust: adjustOf(adjustments) }).where(eq(items.id, itemId)).run();
    resettle(t, item.transactionId, (tx?.total ?? 0) % 100 === 0);
    if (tx?.parentId != null) syncGroup(t, tx.parentId);
  });
}

/**
 * Removes one item of a receipt with its share of discounts and markups; the total is what the others are paid,
 * whole tenge if it was. The returned function brings the receipt back as it was.
 */
export function deleteItem(itemId: number): () => void {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item) return () => {};
  const tx = getTransaction(item.transactionId);
  // rounding may move to another item: all of them come back
  const before = db.select().from(items).where(eq(items.transactionId, item.transactionId)).all();
  db.transaction((t) => {
    t.delete(items).where(eq(items.id, itemId)).run();
    resettle(t, item.transactionId, (tx?.total ?? 0) % 100 === 0);
    if (tx?.parentId != null) syncGroup(t, tx.parentId);
  });
  return () =>
    db.transaction((t) => {
      t.delete(items).where(eq(items.transactionId, item.transactionId)).run();
      for (const it of before) t.insert(items).values(it).run();
      if (tx) t.update(transactions).set({ total: tx.total }).where(eq(transactions.id, tx.id)).run();
      if (tx?.parentId != null) syncGroup(t, tx.parentId);
    });
}

const replaced = (list: string[], from: string, to: string | null) => [...new Set(list.flatMap((x) => (x === from ? (to ?? []) : x)))];

function replaceTag(from: string, to: string | null) {
  db.transaction((t) => {
    for (const { id, tags } of t.select({ id: items.id, tags: items.tags }).from(items).where(isNotNull(items.tags)).all()) {
      if (!tags?.includes(from)) continue;
      const next = replaced(tags, from, to);
      t.update(items).set({ tags: next.length ? next : null }).where(eq(items.id, id)).run();
    }
  });
}

/** Takes every tag but the given ones off all operations. */
export function keepOnlyTags(keep: string[]) {
  db.transaction((t) => {
    for (const { id, tags } of t.select({ id: items.id, tags: items.tags }).from(items).where(isNotNull(items.tags)).all()) {
      const next = (tags ?? []).filter((tag) => keep.includes(tag));
      if (next.length !== tags?.length) t.update(items).set({ tags: next.length ? next : null }).where(eq(items.id, id)).run();
    }
  });
}

/** Takes a tag off every operation that has it. */
export const deleteTag = (tag: string) => replaceTag(tag, null);
/** Renames a tag everywhere; into a tag that exists, the two become one. */
export const renameTag = (from: string, to: string) => replaceTag(from, to);

function replaceInGroups(t: Tx, from: string, to: string | null) {
  for (const { id, places } of t.select({ id: transactions.id, places: transactions.places }).from(transactions).where(isNotNull(transactions.places)).all()) {
    if (!places?.includes(from)) continue;
    const next = replaced(places, from, to);
    t.update(transactions).set({ places: next.length ? next : null }).where(eq(transactions.id, id)).run();
  }
}

/** Renames a place everywhere; the name holds for the store's future receipts too. */
export function renamePlace(from: string, to: string) {
  db.transaction((t) => {
    const stores = t.selectDistinct({ bin: transactions.storeBin }).from(transactions).where(and(eq(transactions.storeName, from), isNotNull(transactions.storeBin))).all();
    for (const { bin } of stores) saveMerchantName(t, bin!, to);
    t.update(transactions).set({ storeName: to }).where(eq(transactions.storeName, from)).run();
    replaceInGroups(t, from, to);
  });
}

/** Clears a place from manual and imported entries and from groups; what a receipt says stays. */
export function deletePlace(place: string) {
  db.transaction((t) => {
    t.update(transactions).set({ storeName: null }).where(and(eq(transactions.storeName, place), ne(transactions.source, 'qr'))).run();
    replaceInGroups(t, place, null);
  });
}

// ---------- groups ----------

export const groupChildren = (parentId: number) =>
  db.select({ id: transactions.id }).from(transactions).where(eq(transactions.parentId, parentId)).all().map((r) => r.id);

/** A group's total follows its operations; with fewer than two left it is no group, and the one left goes back to the list. */
function syncGroup(t: Tx, parentId: number) {
  const children = t.select({ total: transactions.total }).from(transactions).where(eq(transactions.parentId, parentId)).all();
  if (children.length < 2) {
    t.update(transactions).set({ parentId: null }).where(eq(transactions.parentId, parentId)).run();
    t.delete(transactions).where(eq(transactions.id, parentId)).run();
    return;
  }
  t.update(transactions).set({ total: children.reduce((sum, c) => sum + c.total, 0) }).where(eq(transactions.id, parentId)).run();
}

/** After an operation changed: a group holds one month, so moving to another takes it out of the group. */
function settleInGroup(t: Tx, id: number) {
  const tx = t.select({ parentId: transactions.parentId, occurredAt: transactions.occurredAt }).from(transactions).where(eq(transactions.id, id)).get();
  if (tx?.parentId == null) return;
  const parent = t.select({ occurredAt: transactions.occurredAt }).from(transactions).where(eq(transactions.id, tx.parentId)).get();
  if (parent && parent.occurredAt.slice(0, 7) !== tx.occurredAt.slice(0, 7)) {
    t.update(transactions).set({ parentId: null }).where(eq(transactions.id, id)).run();
  }
  syncGroup(t, tx.parentId);
}

/** After operations were removed in bulk, past the code that keeps groups in step. */
export function syncAllGroups() {
  db.transaction((t) => {
    for (const { id } of t.select({ id: transactions.id }).from(transactions).where(eq(transactions.source, 'group')).all()) syncGroup(t, id);
  });
}

export type GroupInput = {
  /** the group being edited */
  id?: number;
  title: string;
  occurredAt: string;
  note: string | null;
  /** tags that go on every operation of the group, and ones that come off them: a group has none of its own */
  addTags: string[];
  removeTags: string[];
  places: string[];
  /** operations already in the database that belong to the group now */
  existingIds: number[];
  /** new operations entered on the group's screen */
  newLines: ManualInput[];
};

/** Writes a group and everything entered on its screen at once: until now none of it was in the database. */
export function saveGroup(input: GroupInput): number {
  return db.transaction((t) => {
    const values = {
      kind: 'expense' as const,
      source: 'group' as const,
      status: 'ok' as const,
      title: input.title.trim(),
      occurredAt: input.occurredAt,
      note: input.note?.trim() || null,
      places: input.places.length ? input.places : null,
    };
    const id = input.id
      ? (t.update(transactions).set(values).where(eq(transactions.id, input.id)).run(), input.id)
      : t.insert(transactions).values({ ...values, total: 0 }).returning({ id: transactions.id }).get().id;
    t.update(transactions).set({ parentId: null }).where(eq(transactions.parentId, id)).run();
    const ids = [...input.existingIds, ...input.newLines.map((line) => writeManual(t, line))];
    // an operation taken from another group must not leave that one empty
    const others = t.selectDistinct({ parentId: transactions.parentId }).from(transactions).where(and(inArray(transactions.id, ids), isNotNull(transactions.parentId))).all();
    t.update(transactions).set({ parentId: id }).where(inArray(transactions.id, ids)).run();
    for (const { parentId } of others) syncGroup(t, parentId!);
    retag(t, ids, input.addTags, input.removeTags);
    syncGroup(t, id);
    return id;
  });
}

/** Deletes a group: its operations go back to the list, or go too. */
export function deleteGroup(id: number, withOperations: boolean) {
  db.transaction((t) => {
    if (withOperations) t.delete(transactions).where(eq(transactions.parentId, id)).run();
    else t.update(transactions).set({ parentId: null }).where(eq(transactions.parentId, id)).run();
    t.delete(transactions).where(eq(transactions.id, id)).run();
  });
}

const lineFields = {
  id: transactions.id,
  source: transactions.source,
  total: transactions.total,
  note: transactions.note,
  storeName: transactions.storeName,
  occurredAt: transactions.occurredAt,
};

export type GroupLine = ReturnType<typeof groupCandidates>[number];

/** The operations of a group's screen, in the order given. */
export function groupLines(ids: number[]): GroupLine[] {
  if (!ids.length) return [];
  const rows = withTopCategory(db.select(lineFields).from(transactions).where(inArray(transactions.id, ids)).all());
  return ids.flatMap((id) => rows.filter((r) => r.id === id));
}

/** What can join a group of this month: expenses that are done and in no other group, the newest first. */
export const groupCandidates = (month: string, except: number[]) =>
  withTopCategory(
    db
      .select(lineFields)
      .from(transactions)
      .where(
        and(
          // a range, not LIKE 'YYYY-MM%': SQLite's LIKE cannot use the date index (R14)
          gte(transactions.occurredAt, monthRange(month).start),
          lt(transactions.occurredAt, monthRange(month).end),
          eq(transactions.kind, 'expense'),
          eq(transactions.status, 'ok'),
          ne(transactions.source, 'group'),
          // the "+" keeps SQLite on the date index: almost every operation has no parent, the parent index narrows nothing
          sql`+${transactions.parentId} IS NULL`,
        ),
      )
      .orderBy(desc(transactions.occurredAt))
      .all()
      .filter((r) => !except.includes(r.id)),
  );

/** Deletes an operation; the returned function puts it back, same ids, for "undo" right after. */
export function deleteTransaction(id: number): () => void {
  const tx = getTransaction(id);
  const lines = getItems(id);
  // taking out the second to last operation dissolves a group: undo brings it back as it was
  const parent = tx?.parentId != null ? getTransaction(tx.parentId) : undefined;
  const siblings = parent ? groupChildren(parent.id).filter((childId) => childId !== id) : [];
  db.transaction((t) => {
    t.delete(transactions).where(eq(transactions.id, id)).run();
    if (parent) syncGroup(t, parent.id);
  });
  return () =>
    db.transaction((t) => {
      if (parent && !getTransaction(parent.id)) t.insert(transactions).values(parent).run();
      if (parent) t.update(transactions).set({ parentId: parent.id }).where(inArray(transactions.id, siblings)).run();
      if (tx) t.insert(transactions).values(tx).run();
      if (lines.length) t.insert(items).values(lines).run();
      if (parent) syncGroup(t, parent.id);
    });
}

export const clearBankNotifications = () => db.delete(bankNotifications).run();

/** Wipes everything except categories: transactions, items, learned rules, store names. */
export function clearAllData() {
  db.transaction((t) => {
    t.delete(items).run();
    t.delete(transactions).run();
    t.delete(categoryRules).run();
    t.delete(merchants).run();
    t.delete(products).run();
  });
}

/** Accounts are settings, like categories: «Удалить все операции» keeps them, a reset of the app does not. */
export function clearAccounts() {
  db.delete(accounts).run();
}

// ---------- reads ----------

export const countTransactions = () => db.select({ n: count() }).from(transactions).get()?.n ?? 0;

export const getTransaction = (id: number) =>
  db.select().from(transactions).where(eq(transactions.id, id)).get();

export const getItems = (txId: number) =>
  db.select().from(items).where(eq(items.transactionId, txId)).orderBy(asc(items.position)).all();

// ---------- bank notifications (collector) ----------

/**
 * Moves notifications the native collector gathered into the database; returns how many were new.
 * The native side forgets them only after the transaction: a failed write gets them again next time,
 * and the ones already saved are skipped by their uid.
 */
export function importCollectedNotifications(): number {
  // codes kept before this filter existed go too (the collector stored them from 2026-11-01)
  db.delete(bankNotifications).where(like(bankNotifications.text, '%Код:%')).run();
  // and the duplicates saved before 0.7.1, once
  if (!Storage.getItemSync('pushDupesRemoved')) {
    removeDuplicatePushes();
    Storage.setItemSync('pushDupesRemoved', '1');
  }
  const collected = drainCollected();
  if (!collected.length) return 0;
  // only Kaspi.kz: the collector took any package with "kaspi" in its name before 0.8.0
  const raw = collected.filter((n) => isTakenPackage(n.package) && !isOneTimeCode(n.text));
  let added = 0;
  db.transaction((t) => {
    for (const n of raw) {
      const title = n.title ?? null;
      const text = n.text ?? null;
      const postedAt = toLocalIso(new Date(n.postTime));
      // Kaspi posts the same push 2–3 times within a second: one is enough
      if (isDuplicatePush(t, { package: n.package, title, text, postedAt })) continue;
      const res = t
        .insert(bankNotifications)
        .values({
          uid: `${n.key}|${n.postTime}|${title ?? ''}|${text ?? ''}`,
          package: n.package,
          postedAt,
          title,
          text,
          bigText: n.bigText ?? null,
          lines: n.lines?.length ? JSON.stringify(n.lines) : null,
          subText: n.subText ?? null,
        })
        .onConflictDoNothing()
        .run();
      added += res.changes;
    }
  });
  ackCollected();
  return added;
}

/** A one-time payment code ("Код: 123456"): never stored, nothing in it is about money spent. */
export const isOneTimeCode = (text: string | undefined | null) => !!text && /Код:\s*\d{4,8}/.test(text);

export const listBankNotifications = () =>
  db.select().from(bankNotifications).orderBy(desc(bankNotifications.postedAt), desc(bankNotifications.id)).all();

/** Shares the collected notifications as a JSON file (samples for writing the parsers). */
export async function exportBankNotifications() {
  const rows = listBankNotifications();
  const file = new File(Paths.cache, `qrych-kaspi-notifications-${toLocalIso(new Date()).slice(0, 10)}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(rows, null, 2));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
}
