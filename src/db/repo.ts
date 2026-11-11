import { and, asc, count, countDistinct, desc, eq, gte, inArray, isNotNull, isNull, like, max, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Storage from 'expo-sqlite/kv-store';

import { DICTIONARY_VERSION, guessType } from '@/lib/autocat';
import { catalogType } from '@/lib/catalogType';
import { cleanItemName, ITEM_NAME_VERSION } from '@/lib/itemName';
import { type ProductType, typeCategory, typeWithin } from '@/lib/productTypes';
import { toLocalIso } from '@/lib/dates';
import { drainCollected } from '@/lib/kaspiNotifications';
import { type NoteUse, unionTags } from '@/lib/notes';
import type { StoreUse } from '@/lib/stores';
import {
  fetchReceiptJson,
  needsPage,
  OfdError,
  parseQrUrl,
  type ParsedItem,
  type ParsedReceipt,
} from '@/lib/ofd';
import { parseStoredReceipt, parseTtcReceipt, TTC_PROVIDER, ttcReceiptBlock } from '@/lib/ofdTtc';

import { withTopCategory } from './analytics';
import { db } from './client';
import { DEFAULT_CATEGORIES } from './defaultCategories';
import {
  bankNotifications,
  categories,
  type CategorySource,
  categoryRules,
  type Item,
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

/** Ids of categories that can be picked: not archived and not under an archived section. */
function activeCategoryIds(): Set<number> {
  const all = db.select({ id: categories.id, parentId: categories.parentId, archived: categories.archived, deleted: categories.deleted }).from(categories).all();
  const archived = new Set(all.filter((c) => c.archived || c.deleted).map((c) => c.id));
  return new Set(all.filter((c) => !archived.has(c.id) && !(c.parentId != null && archived.has(c.parentId))).map((c) => c.id));
}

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
      for (const it of t.select({ transactionId: items.transactionId, sum: items.sum }).from(items).where(inArray(items.categoryId, ids)).all()) {
        removed.set(it.transactionId, (removed.get(it.transactionId) ?? 0) + it.sum);
      }
      t.delete(items).where(inArray(items.categoryId, ids)).run();
      for (const [txId, sum] of removed) {
        const parentId = t.select({ parentId: transactions.parentId }).from(transactions).where(eq(transactions.id, txId)).get()?.parentId;
        if (parentId != null) parents.add(parentId);
        const left = t.select({ n: count() }).from(items).where(eq(items.transactionId, txId)).get()?.n ?? 0;
        if (left === 0) t.delete(transactions).where(eq(transactions.id, txId)).run();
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

// ---------- auto-categorization ----------

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

function ruleKeys(item: Pick<Item, 'ntin' | 'nameRaw'>): string[] {
  const keys: string[] = [];
  if (item.ntin) keys.push(`ntin:${item.ntin}`);
  if (item.nameRaw) keys.push(`name:${normalize(item.nameRaw)}`);
  return keys;
}

type Guess = { categoryId: number | null; categorySource: CategorySource | null; type: ProductType | null };

/** A product's key in the products table: its NTIN, or its raw receipt line for items without one. */
const productKey = (item: { ntin: string | null; nameRaw: string | null }) => (item.ntin ? item.ntin : `name:${normalize(item.nameRaw ?? '')}`);

/**
 * Learned product rule → explicit store rule → the user's rule for the product's type → the type's
 * default category. The type comes from the national catalog's card (products table) or, without one,
 * from the dictionary over the raw and the cleaned name (DECISIONS «Автокатегории: Нацкаталог и типы товара»).
 */
function makeGuesser(storeBin: string | null, extraRules: Record<string, number> = {}) {
  // archived categories are never guessed: neither by a learned rule nor by a type
  const active = activeCategoryIds();
  const rules = new Map(
    [...db.select().from(categoryRules).all().map((r) => [r.key, r.categoryId] as const), ...Object.entries(extraRules)].filter(([, id]) =>
      active.has(id),
    ),
  );
  const byKey = new Map(
    db
      .select({ id: categories.id, key: categories.key })
      .from(categories)
      .all()
      .filter((c) => c.key && active.has(c.id))
      .map((c) => [c.key!, c.id]),
  );
  // a type's subcategory archived by the user: its section takes the item
  const categoryOf = (key: string | null) => (key ? (byKey.get(key) ?? byKey.get(key.split('.')[0])) : undefined);
  // catalog cards and types the user picked (status 'user', keyed by NTIN or by `name:<raw line>`)
  const cardTypes = new Map(
    db
      .select({ ntin: products.ntin, type: products.type })
      .from(products)
      .where(and(inArray(products.status, ['found', 'user']), isNotNull(products.type)))
      .all()
      .map((r) => [r.ntin, r.type!]),
  );
  const storeCategory = storeBin ? rules.get(`bin:${storeBin}`) : undefined;

  return (item: Pick<ParsedItem, 'ntin' | 'nameRaw'>): Guess => {
    const fromCard = (item.ntin ? cardTypes.get(item.ntin) : undefined) ?? cardTypes.get(productKey({ ntin: null, nameRaw: item.nameRaw }));
    // the cleaned name too: it has Kazakh words in Russian ("шырын" → "сок")
    const type = fromCard ?? guessType(`${item.nameRaw} ${cleanItemName(item.nameRaw).name}`);
    const auto: CategorySource = fromCard ? 'catalog' : 'dict';
    for (const key of ruleKeys(item)) {
      const id = rules.get(key);
      if (id) return { categoryId: id, categorySource: 'rule', type };
    }
    if (storeCategory) return { categoryId: storeCategory, categorySource: 'store', type };
    if (!type) return { categoryId: null, categorySource: null, type: null };
    const byType = rules.get(`type:${type}`);
    if (byType) return { categoryId: byType, categorySource: 'rule', type };
    const id = categoryOf(typeCategory(type));
    return id ? { categoryId: id, categorySource: auto, type } : { categoryId: null, categorySource: null, type };
  };
}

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
  if (!tx?.qrUrl) return { ok: false, error: 'Нет ссылки из QR' };

  const q = parseQrUrl(tx.qrUrl);
  // an OFD the app cannot ask yet: nothing changes, the receipt keeps its amount and time
  if (!q.supported) return { ok: false, error: `unsupportedHost|${q.host}` };
  // nothing to ask in the background: the receipt comes when the user opens its page
  if (needsPage(q)) return { ok: false, error: 'needsPage' };
  let json: any;
  let parsed;
  try {
    json = await fetchReceiptJson(q);
    parsed = parseStoredReceipt(json, q);
  } catch (e) {
    const error = e instanceof OfdError ? e.stored : `network|${e instanceof Error ? e.message : String(e)}`;
    const retryable = !(e instanceof OfdError) || e.retryable;
    db.update(transactions)
      .set({
        // a receipt already entered by hand stays a valid manual entry while OFD keeps failing
        ...(tx.source === 'qr' && { status: retryable ? ('pending' as const) : ('error' as const) }),
        lastError: error,
        attempts: tx.attempts + 1,
        lastAttemptAt: toLocalIso(new Date()),
      })
      .where(eq(transactions.id, id))
      .run();
    return { ok: false, error };
  }

  saveParsedReceipt(tx, parsed, json);
  return { ok: true };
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

/** Fills a receipt transaction with parsed OFD data and guessed categories. */
export function saveParsedReceipt(tx: Transaction, parsed: ParsedReceipt, json: any) {
  const id = tx.id;
  // base64 protobuf duplicates of the same data, ~2x the size
  delete json?.ticket?.payload;
  delete json?.ticket?.requestPayload;

  const guess = makeGuesser(parsed.storeBin);
  const alias = parsed.storeBin
    ? db.select().from(merchants).where(eq(merchants.bin, parsed.storeBin)).get()
    : undefined;

  db.transaction((t) => {
    // a receipt entered by hand meanwhile may have tags: they go on what OFD gives
    const kept = unionTags(t.select({ tags: items.tags }).from(items).where(eq(items.transactionId, id)).all().map((r) => r.tags));
    t.delete(items).where(eq(items.transactionId, id)).run();
    parsed.items.forEach((it, position) =>
      t.insert(items).values({ ...it, transactionId: id, position, ...guess(it), tags: kept.length ? kept : null }).run(),
    );
    t.update(transactions)
      .set({
        // also a receipt entered by hand meanwhile: OFD's items replace the manual guess, the note stays
        source: 'qr',
        status: 'ok',
        occurredAt: parsed.occurredAt || tx.occurredAt,
        total: parsed.total,
        storeName: alias?.name ?? parsed.storeName,
        storeBin: parsed.storeBin,
        storeAddress: parsed.storeAddress,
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

/** The link is a receipt of an OFD the app can ask. */
export function isSupportedQr(url: string): boolean {
  try {
    return parseQrUrl(url).supported;
  } catch {
    return false;
  }
}

/** Re-reads saved receipts flagged as "items ≠ total" with the current parser (e.g. after the rounding rule). */
export function recheckMismatches() {
  const flagged = db
    .select({ id: transactions.id, rawJson: transactions.rawJson, kkmId: transactions.kkmId, fiscalId: transactions.fiscalId })
    .from(transactions)
    .where(eq(transactions.lastError, 'mismatch'))
    .all();
  for (const tx of flagged) {
    if (!tx.rawJson) continue;
    try {
      const parsed = parseStoredReceipt(JSON.parse(tx.rawJson), { kkmId: tx.kkmId ?? '', fiscalId: tx.fiscalId ?? '' });
      if (!parsed.mismatch) db.update(transactions).set({ lastError: null }).where(eq(transactions.id, tx.id)).run();
    } catch {
      // a receipt the parser no longer reads keeps its flag
    }
  }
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
}

/**
 * Where an item's category came from, when it may be guessed again: the dictionary, the catalog, a store
 * rule or a rule (a product's or a type's). One list for guessing again, for remembering a product and for
 * counting what a type rule would move — three lists that drifted apart let «запомнить для товара» skip
 * catalog guesses (R4) and a type rule move items only once (R5). Never overwritten: `user` (picked for
 * this item), `receipt` («всё в одну категорию»), `import`. Guessing a `rule` item again is safe: a
 * product's own rule comes first in makeGuesser, so a remembered product stays put.
 */
const OVERRIDABLE: CategorySource[] = ['dict', 'catalog', 'store', 'rule'];
const overridable = (source: CategorySource | null) => source == null || OVERRIDABLE.includes(source);

type ItemChange = { id: number; set: Partial<Guess>; moves: boolean };

/**
 * What guessing again would change, without changing it: the type always, the category only when it may
 * be guessed again. An item in a deleted category keeps it: that is what its history shows. `extraRules`
 * pretend a rule exists, so «перенесём N» is counted by the same code that then moves the items.
 */
function planReguess(where: SQL, extraRules: Record<string, number> = {}): ItemChange[] {
  const rows = db
    .select({
      id: items.id,
      nameRaw: items.nameRaw,
      name: items.name,
      ntin: items.ntin,
      type: items.type,
      categoryId: items.categoryId,
      categorySource: items.categorySource,
      storeBin: transactions.storeBin,
    })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(eq(transactions.source, 'qr'), where))
    .all();
  const guessers = new Map<string | null, ReturnType<typeof makeGuesser>>();
  const deleted = new Set(db.select({ id: categories.id }).from(categories).where(eq(categories.deleted, true)).all().map((c) => c.id));
  const changes: ItemChange[] = [];
  for (const row of rows) {
    let guess = guessers.get(row.storeBin);
    if (!guess) guessers.set(row.storeBin, (guess = makeGuesser(row.storeBin, extraRules)));
    const g = guess({ ntin: row.ntin, nameRaw: row.nameRaw ?? row.name });
    const keep = !overridable(row.categorySource) || (row.categoryId != null && deleted.has(row.categoryId));
    if (keep) {
      if (g.type !== row.type) changes.push({ id: row.id, set: { type: g.type }, moves: false });
    } else if (g.categoryId !== row.categoryId || g.categorySource !== row.categorySource || g.type !== row.type) {
      changes.push({ id: row.id, set: g, moves: g.categoryId !== row.categoryId });
    }
  }
  return changes;
}

/** Receipt items guessed again (planReguess) and saved. */
function reguessItems(where: SQL) {
  const changes = planReguess(where);
  db.transaction((t) => {
    for (const c of changes) t.update(items).set(c.set).where(eq(items.id, c.id)).run();
  });
}

/** Catalog cards get their type again from what was saved of them; a type picked by hand (`user`) stays. */
function retypeProducts() {
  const rows = db.select().from(products).where(eq(products.status, 'found')).all();
  db.transaction((t) => {
    for (const p of rows) {
      const type = catalogType({ name: p.name, tnved: p.tnved, categories: p.categories ?? [] });
      if (type !== p.type) t.update(products).set({ type }).where(eq(products.ntin, p.ntin)).run();
    }
  });
}

/**
 * After a dictionary or type list update, all receipt items are guessed again (reguessItems), and imported
 * expenses get their type from their name or note (typeImportedItems). Once per version.
 */
export function reguessReceiptItems() {
  if (Storage.getItemSync('dictionaryVersion') === String(DICTIONARY_VERSION)) return;
  retypeProducts();
  reguessItems(isNotNull(items.id));
  typeImportedItems();
  Storage.setItemSync('dictionaryVersion', String(DICTIONARY_VERSION));
}

/**
 * Imported expenses (Money Manager, CSV) get a type the way the import now gives it: by the dictionary over
 * the item's name or the operation's note, kept only when it fits the item's category. Their categories stay:
 * the import's mapping set them (category_source 'import').
 */
function typeImportedItems() {
  const keys = new Map(db.select({ id: categories.id, key: categories.key }).from(categories).all().map((c) => [c.id, c.key]));
  const rows = db
    .select({ id: items.id, name: items.name, note: transactions.note, categoryId: items.categoryId, type: items.type })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(and(inArray(transactions.source, ['mm', 'csv']), eq(transactions.kind, 'expense')))
    .all();
  db.transaction((t) => {
    for (const row of rows) {
      const text = row.name || row.note;
      const type = text ? typeWithin(guessType(text), row.categoryId != null ? keys.get(row.categoryId) : null) : null;
      if (type !== row.type) t.update(items).set({ type }).where(eq(items.id, row.id)).run();
    }
  });
}

/** Items of these products guessed again: the national catalog has just told what they are. */
export function reguessProducts(ntins: string[]) {
  if (ntins.length) reguessItems(inArray(items.ntin, ntins));
}

// ---------- manual entries ----------

export type ManualInput = {
  kind: Kind;
  /** the whole purchase */
  amount: number;
  /** category of what's left after the parts */
  categoryId: number;
  /** a purchase group by category: each part is its own item, the rest stays in categoryId */
  parts: { categoryId: number; amount: number }[];
  note: string | null;
  store: string | null;
  /** who an income came from */
  counterparty: string | null;
  tags: string[];
  occurredAt: string;
};

/** Saves a manual entry: one item, or the main item plus parts when the purchase is split. */
export function saveManual(input: ManualInput, id?: number): number {
  return db.transaction((t) => {
    const txId = writeManual(t, input, id);
    settleInGroup(t, txId);
    return txId;
  });
}

function writeManual(t: Tx, input: ManualInput, id?: number): number {
  const note = input.note?.trim() || null;
  const rest = input.amount - input.parts.reduce((a, p) => a + p.amount, 0);
  if (rest <= 0 || input.parts.some((p) => p.amount <= 0)) throw new Error('parts exceed the total');
  // manual items have no product name of their own: screens show their category instead
  const lines = [
    { name: note ?? '', sum: rest, categoryId: input.categoryId },
    ...input.parts.map((p) => ({ name: '', sum: p.amount, categoryId: p.categoryId })),
  ];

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
    // a receipt OFD never gave, entered by hand, is an ordinary manual entry from now on
    source: previous === 'mm' || previous === 'csv' ? previous : ('manual' as const),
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

/**
 * Sets an item's category and, unless `remember` is off, remembers it for the same product in other receipts.
 * Without remembering it is «только в этом чеке»: the item is picked by hand, so nothing guessed overrides it later.
 */
export function setItemCategory(itemId: number, categoryId: number, remember = true) {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item) return;
  db.transaction((t) => {
    t.update(items).set({ categoryId, categorySource: 'user' }).where(eq(items.id, itemId)).run();
    if (remember) learn(t, item, categoryId);
  });
}

/** The item is a product something can be remembered for (a receipt line, not a manual entry). */
export const canRemember = (item: Pick<Item, 'ntin' | 'nameRaw'>) => ruleKeys(item).length > 0;

/**
 * Puts every item of a receipt into one category (pharmacy, cafe...) and remembers it for the store,
 * so future receipts from there land in the same category unless a product rule says otherwise.
 */
/**
 * «Всё в одну категорию»: only this receipt. Nothing is learned for its products — a canteen lunch in «Кафе»
 * must not send mayonnaise from other stores there (DECISIONS «Всё в одну категорию: только этот чек»).
 */
export function setTransactionCategory(txId: number, categoryId: number) {
  db.update(items).set({ categoryId, categorySource: 'receipt' }).where(eq(items.transactionId, txId)).run();
}

/** All items of the receipt were put into one category by «Всё в одну категорию». */
export const isWholeReceipt = (list: Pick<Item, 'categorySource'>[]) => list.length > 0 && list.every((it) => it.categorySource === 'receipt');

/** «Разложить по товарам»: the receipt's items go back to the guessing, as before «Всё в одну категорию». */
export function splitReceiptByItems(txId: number) {
  db.update(items)
    .set({ categorySource: null })
    .where(and(eq(items.transactionId, txId), eq(items.categorySource, 'receipt')))
    .run();
  reguessItems(eq(items.transactionId, txId));
}

// ---------- learning by type and by store (DECISIONS «Автокатегории: Нацкаталог и типы товара») ----------

/** The category a type goes to now: the user's rule for it, else its default (or that section, if archived). */
export function typeCategoryId(type: ProductType): number | null {
  const rule = db.select().from(categoryRules).where(eq(categoryRules.key, `type:${type}`)).get();
  const active = activeCategoryIds();
  if (rule && active.has(rule.categoryId)) return rule.categoryId;
  const key = typeCategory(type);
  if (!key) return null;
  const byKey = (k: string) => db.select({ id: categories.id }).from(categories).where(eq(categories.key, k)).get()?.id;
  const id = byKey(key);
  if (id != null && active.has(id)) return id;
  const root = byKey(key.split('.')[0]);
  return root != null && active.has(root) ? root : null;
}

/** Where an item's type came from, for «Тип: Соки · Нацкаталог». */
export function itemTypeSource(item: Pick<Item, 'ntin' | 'nameRaw' | 'type'>): 'user' | 'catalog' | 'dictionary' | null {
  if (!item.type) return null;
  const card = db.select({ status: products.status, type: products.type }).from(products).where(eq(products.ntin, productKey(item))).get();
  if (card?.status === 'user') return 'user';
  return card?.status === 'found' && card.type === item.type ? 'catalog' : 'dictionary';
}

/**
 * How many other purchases of a type a rule would move: counted by planning the move itself with the rule
 * pretended, so the number in «А в следующий раз?» is what setTypeCategory then does (a remembered
 * product, a store rule or a picked item stay, and are not counted).
 */
export function countTypeMoves(type: ProductType, categoryId: number, exceptItemId: number): number {
  return planReguess(eq(items.type, type), { [`type:${type}`]: categoryId }).filter((c) => c.moves && c.id !== exceptItemId).length;
}

/** How many other receipts of a store there are. */
export const countStoreReceipts = (bin: string, exceptTxId: number) =>
  db.select({ n: count() }).from(transactions).where(and(eq(transactions.storeBin, bin), ne(transactions.id, exceptTxId))).get()?.n ?? 0;

/** "All juice goes here": a rule for the type; items of it that were guessed follow at once. */
export function setTypeCategory(type: ProductType, categoryId: number) {
  db.transaction((t) => upsertRule(t, `type:${type}`, categoryId));
  reguessItems(eq(items.type, type));
}

/**
 * The user says what a product is: kept for the product (by NTIN, or by its raw line), above the catalog;
 * every item of it gets the type, and the guessed ones its category.
 */
export function setItemType(itemId: number, type: ProductType) {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item) return;
  const ntin = productKey(item);
  const checkedAt = toLocalIso(new Date());
  db.insert(products)
    .values({ ntin, type, status: 'user', attempts: 0, checkedAt })
    .onConflictDoUpdate({ target: products.ntin, set: { type, status: 'user', checkedAt } })
    .run();
  reguessItems(item.ntin ? eq(items.ntin, item.ntin) : eq(items.nameRaw, item.nameRaw ?? ''));
}

/** "This store always goes here": its receipts are put whole into the category, above types. */
export function setStoreCategory(bin: string, categoryId: number) {
  db.transaction((t) => upsertRule(t, `bin:${bin}`, categoryId));
  reguessItems(eq(transactions.storeBin, bin));
}

export function clearStoreCategory(bin: string) {
  db.delete(categoryRules).where(eq(categoryRules.key, `bin:${bin}`)).run();
  reguessItems(eq(transactions.storeBin, bin));
}

/** Stores with a "whole receipt into one category" rule, with the name they are shown by. */
export function listStoreRules(): { bin: string; name: string; categoryId: number }[] {
  const rules = db.select().from(categoryRules).where(like(categoryRules.key, 'bin:%')).all();
  return rules.map((r) => {
    const bin = r.key.slice(4);
    const merchant = db.select().from(merchants).where(eq(merchants.bin, bin)).get();
    const fromReceipt = db
      .select({ name: transactions.storeName })
      .from(transactions)
      .where(eq(transactions.storeBin, bin))
      .orderBy(desc(transactions.occurredAt))
      .limit(1)
      .get();
    return { bin, name: merchant?.name ?? fromReceipt?.name ?? bin, categoryId: r.categoryId };
  });
}

function upsertRule(t: Tx, key: string, categoryId: number) {
  const now = toLocalIso(new Date());
  t.insert(categoryRules)
    .values({ key, categoryId, updatedAt: now })
    .onConflictDoUpdate({ target: categoryRules.key, set: { categoryId, updatedAt: now } })
    .run();
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function learn(t: Tx, item: Item, categoryId: number) {
  const keys = ruleKeys(item);
  if (!keys.length) return; // manual entries have no product identity
  for (const key of keys) upsertRule(t, key, categoryId);
  // the same product in other receipts, unless its category was picked by hand, for the receipt or imported
  const sameProduct = item.ntin ? eq(items.ntin, item.ntin) : eq(items.nameRaw, item.nameRaw!);
  const notPicked = or(isNull(items.categorySource), inArray(items.categorySource, OVERRIDABLE));
  t.update(items)
    .set({ categoryId, categorySource: 'rule' })
    .where(and(sameProduct, notPicked, ne(items.id, item.id)))
    .run();
}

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
    for (const [id, { operationId, tags }] of snapshot) {
      const next = operationIds.includes(operationId) ? unionTags([(tags ?? []).filter((x) => !remove.includes(x)), add]) : (tags ?? []);
      t.update(items).set({ tags: next.length ? next : null }).where(eq(items.id, id)).run();
    }
  });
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
 * A new sum for one item of a receipt (the line, all its quantity): the price per unit follows it, the receipt's
 * total moves by the difference — a discount on the receipt stays as it was.
 */
export function setItemSum(itemId: number, sum: number) {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item || sum < 0 || sum === item.sum) return;
  const tx = getTransaction(item.transactionId);
  db.transaction((t) => {
    const price = item.quantity > 0 ? Math.round(sum / item.quantity) : sum;
    t.update(items).set({ sum, price }).where(eq(items.id, itemId)).run();
    t.update(transactions).set({ total: Math.max(0, (tx?.total ?? 0) + sum - item.sum) }).where(eq(transactions.id, item.transactionId)).run();
    if (tx?.parentId != null) syncGroup(t, tx.parentId);
  });
}

/** Removes one item of a receipt and takes its sum off the total; the returned function brings both back. */
export function deleteItem(itemId: number): () => void {
  const item = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!item) return () => {};
  const tx = getTransaction(item.transactionId);
  db.transaction((t) => {
    t.delete(items).where(eq(items.id, itemId)).run();
    t.update(transactions).set({ total: Math.max(0, (tx?.total ?? 0) - item.sum) }).where(eq(transactions.id, item.transactionId)).run();
    if (tx?.parentId != null) syncGroup(t, tx.parentId);
  });
  return () =>
    db.transaction((t) => {
      t.insert(items).values(item).run();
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
          like(transactions.occurredAt, `${month}%`),
          eq(transactions.kind, 'expense'),
          eq(transactions.status, 'ok'),
          ne(transactions.source, 'group'),
          isNull(transactions.parentId),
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

// ---------- reads ----------

export const countTransactions = () => db.select({ n: count() }).from(transactions).get()?.n ?? 0;

export const getTransaction = (id: number) =>
  db.select().from(transactions).where(eq(transactions.id, id)).get();

export const getItems = (txId: number) =>
  db.select().from(items).where(eq(items.transactionId, txId)).orderBy(asc(items.position)).all();

// ---------- bank notifications (collector) ----------

/** Moves notifications the native collector gathered into the database; returns how many were new. */
export function importCollectedNotifications(): number {
  const raw = drainCollected();
  if (!raw.length) return 0;
  let added = 0;
  db.transaction((t) => {
    for (const n of raw) {
      const title = n.title ?? null;
      const text = n.text ?? null;
      const res = t
        .insert(bankNotifications)
        .values({
          uid: `${n.key}|${n.postTime}|${title ?? ''}|${text ?? ''}`,
          package: n.package,
          postedAt: toLocalIso(new Date(n.postTime)),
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
  return added;
}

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
