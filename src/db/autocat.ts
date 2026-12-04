// Auto-categorization of receipt items: which category an item gets (makeGuesser), guessing again when
// something changes (planReguess / reguessItems), and what the person teaches it — a product, a type, a
// store (DECISIONS «Автокатегории: Нацкаталог и типы товара», «Автокатегории: один список „можно угадать
// заново“»). Moved out of repo.ts unchanged (A1); repo.ts re-exports what screens use.
import { and, count, desc, eq, inArray, isNotNull, isNull, like, lt, ne, or } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import Storage from 'expo-sqlite/kv-store';

import { DICTIONARY_VERSION, guessType } from '@/lib/autocat';
import { catalogType } from '@/lib/catalogType';
import { addOnGuess, buildGuessContext, guessItem, isAddOn, type ItemGuess, productKey, productRuleKeys } from '@/lib/itemGuess';
import { PRODUCT_TYPES, type ProductType, typeCategory, typeWithin } from '@/lib/productTypes';
import { toLocalIso } from '@/lib/dates';
import type { ParsedItem } from '@/lib/ofd';

import { db } from './client';
import { categories, type CategorySource, categoryRules, type Item, items, merchants, products, transactions } from './schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Ids of categories that can be picked: not archived and not under an archived section. */
function activeCategoryIds(): Set<number> {
  const all = db.select({ id: categories.id, parentId: categories.parentId, archived: categories.archived, deleted: categories.deleted }).from(categories).all();
  const archived = new Set(all.filter((c) => c.archived || c.deleted).map((c) => c.id));
  return new Set(all.filter((c) => !archived.has(c.id) && !(c.parentId != null && archived.has(c.parentId))).map((c) => c.id));
}

const ruleKeys = productRuleKeys;

type Guess = ItemGuess;

/** Receipt lines with a product rule (by NTIN or by the raw line): what «похожие из истории» learn from. */
function taughtLines(rules: { key: string }[]) {
  const keys = new Set(rules.map((r) => r.key).filter((k) => k.startsWith('ntin:') || k.startsWith('name:')));
  if (!keys.size) return [];
  return db
    .selectDistinct({ ntin: items.ntin, nameRaw: items.nameRaw, name: items.name })
    .from(items)
    .innerJoin(transactions, eq(items.transactionId, transactions.id))
    .where(eq(transactions.source, 'qr'))
    .all()
    .map((r) => ({ ntin: r.ntin, nameRaw: r.nameRaw ?? r.name }))
    .filter((line) => ruleKeys(line).some((k) => keys.has(k)));
}

/** The app side of guessItem: its context from the database (src/lib/itemGuess.ts). */
export function makeGuesser(storeBin: string | null, extraRules: Record<string, number | null> = {}) {
  // a pretended rule replaces a stored one with the same key; null pretends it is gone
  const rules = [
    ...db
      .select({ key: categoryRules.key, categoryId: categoryRules.categoryId })
      .from(categoryRules)
      .all()
      .filter((r) => !(r.key in extraRules)),
    ...Object.entries(extraRules).flatMap(([key, categoryId]) => (categoryId == null ? [] : [{ key, categoryId }])),
  ];
  const ctx = buildGuessContext({
    categories: db
      .select({ id: categories.id, key: categories.key, parentId: categories.parentId, archived: categories.archived, deleted: categories.deleted })
      .from(categories)
      .all(),
    rules,
    products: db
      .select({ ntin: products.ntin, type: products.type, status: products.status })
      .from(products)
      .where(and(inArray(products.status, ['found', 'user']), isNotNull(products.type)))
      .all(),
    storeBin,
    taughtLines: taughtLines(rules),
  });
  return (item: Pick<ParsedItem, 'ntin' | 'nameRaw'>): Guess => guessItem(ctx, item);
}

/**
 * Where an item's category came from, when it may be guessed again: the dictionary, the catalog, a store
 * rule or a rule (a product's or a type's). One list for guessing again, for remembering a product and for
 * counting what a type rule would move — three lists that drifted apart let «запомнить для товара» skip
 * catalog guesses (R4) and a type rule move items only once (R5). Never overwritten: `user` (picked for
 * this item), `receipt` («всё в одну категорию»), `import`. Guessing a `rule` item again is safe: a
 * product's own rule comes first in makeGuesser, so a remembered product stays put.
 */
const OVERRIDABLE: CategorySource[] = ['dict', 'catalog', 'store', 'rule', 'similar'];
const overridable = (source: CategorySource | null) => source == null || OVERRIDABLE.includes(source);

type ItemChange = { id: number; set: Partial<Guess>; moves: boolean };

/**
 * What guessing again would change, without changing it: the type always, the category only when it may
 * be guessed again. An item in a deleted category keeps it: that is what its history shows. `extraRules`
 * pretend a rule exists, so «перенесём N» is counted by the same code that then moves the items.
 */
function planReguess(where: SQL, extraRules: Record<string, number | null> = {}): ItemChange[] {
  const rows = db
    .select({
      id: items.id,
      transactionId: items.transactionId,
      position: items.position,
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
    .orderBy(items.transactionId, items.position)
    .all();
  // an add-on line follows the line above it: as guessed now when that line is in this run, else as saved
  const placed = new Map<string, { categoryId: number | null; categorySource: string | null }>();
  const above = (txId: number, position: number) => {
    const planned = placed.get(`${txId}:${position - 1}`);
    if (planned) return planned;
    const saved = db
      .select({ categoryId: items.categoryId, categorySource: items.categorySource })
      .from(items)
      .where(and(eq(items.transactionId, txId), lt(items.position, position)))
      .orderBy(desc(items.position))
      .limit(1)
      .get();
    return saved ?? null;
  };
  const guessers = new Map<string | null, ReturnType<typeof makeGuesser>>();
  const deleted = new Set(db.select({ id: categories.id }).from(categories).where(eq(categories.deleted, true)).all().map((c) => c.id));
  const changes: ItemChange[] = [];
  for (const row of rows) {
    let guess = guessers.get(row.storeBin);
    if (!guess) guessers.set(row.storeBin, (guess = makeGuesser(row.storeBin, extraRules)));
    const raw = row.nameRaw ?? row.name;
    const g = isAddOn(raw) ? addOnGuess(above(row.transactionId, row.position)) : guess({ ntin: row.ntin, nameRaw: raw });
    const keep = !overridable(row.categorySource) || (row.categoryId != null && deleted.has(row.categoryId));
    placed.set(`${row.transactionId}:${row.position}`, keep ? { categoryId: row.categoryId, categorySource: row.categorySource } : g);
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
  // its add-on lines («-Без сиропа») go with it; a remembered product teaches «похожие» at once: lines
  // with no category, guessed by the dictionary or by another similar one are guessed again
  reguessItems(
    remember
      ? or(eq(items.transactionId, item.transactionId), isNull(items.categorySource), inArray(items.categorySource, ['dict', 'similar']))!
      : eq(items.transactionId, item.transactionId),
  );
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

/**
 * Where every type goes now, read once: the person's rule for it (`byRule`), else the template's address —
 * its category, that section, «Другое» (docs/CATEGORIES.md, rules 1–2). `template` is where it goes without
 * the rule: where «Убрать» sends it back.
 */
export function typeAddresses(without: number[] = []): Map<ProductType, { categoryId: number | null; byRule: boolean; template: number | null }> {
  // `without`: as if these categories were gone (deleted or archived)
  const active = activeCategoryIds();
  for (const id of without) active.delete(id);
  const byKey = new Map<string, number>();
  for (const c of db.select({ id: categories.id, key: categories.key }).from(categories).all()) if (c.key && active.has(c.id)) byKey.set(c.key, c.id);
  const rules = new Map<string, number>();
  for (const r of db.select().from(categoryRules).where(like(categoryRules.key, 'type:%')).all()) if (active.has(r.categoryId)) rules.set(r.key.slice(5), r.categoryId);
  const out = new Map<ProductType, { categoryId: number | null; byRule: boolean; template: number | null }>();
  for (const type of Object.keys(PRODUCT_TYPES) as ProductType[]) {
    const key = typeCategory(type)!;
    const template = byKey.get(key) ?? byKey.get(key.split('.')[0]) ?? byKey.get('other') ?? null;
    const rule = rules.get(type);
    out.set(type, rule != null ? { categoryId: rule, byRule: true, template } : { categoryId: template, byRule: false, template });
  }
  return out;
}

/**
 * The types that go into these categories now, and where each goes once they are gone: the template's address,
 * its section, «Другое» (docs/CATEGORIES.md, rule 2) — said before deleting or archiving.
 */
export function typesLeaving(ids: number[]): { type: ProductType; to: number | null }[] {
  const after = typeAddresses(ids);
  return [...typeAddresses()]
    .filter(([, a]) => a.categoryId != null && ids.includes(a.categoryId))
    .map(([type]) => ({ type, to: after.get(type)?.categoryId ?? null }));
}

/** The category a type goes to now: the user's rule for it, else its default (or that section, or «Другое»). */
export const typeCategoryId = (type: ProductType): number | null => typeAddresses().get(type)?.categoryId ?? null;

/**
 * «Попадает сюда само» on a category's screen: the types it is the address of, with how many items of each
 * are in it now. Rules first, then by purchases.
 */
export function categoryTypes(categoryId: number): { type: ProductType; byRule: boolean; template: number | null; purchases: number }[] {
  const counts = new Map(
    db
      .select({ type: items.type, n: count() })
      .from(items)
      .where(and(eq(items.categoryId, categoryId), isNotNull(items.type)))
      .groupBy(items.type)
      .all()
      .map((r) => [r.type, r.n]),
  );
  return [...typeAddresses()]
    .filter(([, a]) => a.categoryId === categoryId)
    .map(([type, a]) => ({ type, byRule: a.byRule, template: a.template, purchases: counts.get(type) ?? 0 }))
    .sort((a, b) => Number(b.byRule) - Number(a.byRule) || b.purchases - a.purchases);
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

/** How many purchases of a type taking its rule away would move back (planned as clearTypeCategory then does). */
export const countTypeClearMoves = (type: ProductType): number =>
  planReguess(eq(items.type, type), { [`type:${type}`]: null }).filter((c) => c.moves).length;

/** «Убрать»: the type's rule goes, and items of it that were guessed go back to the template's address. */
export function clearTypeCategory(type: ProductType) {
  db.delete(categoryRules).where(eq(categoryRules.key, `type:${type}`)).run();
  reguessItems(eq(items.type, type));
}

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

export function upsertRule(t: Tx, key: string, categoryId: number) {
  const now = toLocalIso(new Date());
  t.insert(categoryRules)
    .values({ key, categoryId, updatedAt: now })
    .onConflictDoUpdate({ target: categoryRules.key, set: { categoryId, updatedAt: now } })
    .run();
}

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
