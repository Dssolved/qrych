// Which category a receipt item gets, as a pure function over what the database knows: the app builds
// the context from SQLite (src/db/autocat.ts makeGuesser), the measurement script from a backup
// (scripts/eval-autocat.mjs), so both run the same rules (DECISIONS «Автокатегории: Нацкаталог и типы
// товара», «Раскладка: пока без внешней модели»). Relative imports only: the script loads it without Metro.

import { scoreType } from './autocat';
import { cleanItemName } from './itemName';
import { type ProductType, typeCategory } from './productTypes';

/** Where an automatic guess came from (a subset of the items' category_source). */
export type GuessSource = 'rule' | 'store' | 'catalog' | 'dict';

export type ItemGuess = { categoryId: number | null; categorySource: GuessSource | null; type: ProductType | null };

export type GuessContext = {
  /** category rules of categories that can be picked: `ntin:`, `name:`, `bin:`, `type:` → category id */
  rules: Map<string, number>;
  /** a built-in category key → the id of that category (or of its section when the subcategory is archived) */
  categoryOf: (key: string | null) => number | undefined;
  /** catalog cards' and the user's types, keyed by NTIN or by `name:<raw line>` */
  cardTypes: Map<string, ProductType>;
  /** the receipt's store BIN */
  storeBin: string | null;
  /** what the place is, by its receipts: a café or a fast-food place sends its food to «Еда вне дома» */
  venue: Venue | null;
};

/** A place whose food goes to «Еда вне дома» whatever it is (DECISIONS «Раскладка: пока без внешней модели»). */
export type Venue = 'cafe' | 'fastfood';

const VENUE_CATEGORY: Record<Venue, string> = { cafe: 'cafe.restaurants', fastfood: 'cafe.fastfood' };

// what a café's lines are: drinks made there, pastry, dishes
const CAFE_TYPES = new Set<ProductType>(['coffee', 'tea', 'ready_meal', 'fast_food', 'bread', 'cakes']);

/** A receipt line as the venue sees it: its code, its type, and whether a service markup came with it. */
export type VenueItem = { ntin: string | null; type: ProductType | null; markup?: boolean };

/**
 * What a place is, by the lines of its receipts. A shop puts product codes (NTIN) on almost every line;
 * a café has none, and most of what it sells is a drink, pastry or a dish — or it adds a service markup.
 * Fast food: a burger or a hot dog among them. null: a shop, or too little to tell; the person's own
 * store rule overrides either way.
 */
export function venueOf(lines: VenueItem[]): Venue | null {
  const uncoded = lines.filter((l) => !l.ntin);
  if (!uncoded.length || uncoded.length * 2 < lines.length) return null;
  const typed = uncoded.filter((l) => l.type);
  const cafe = typed.filter((l) => CAFE_TYPES.has(l.type!)).length;
  if (!uncoded.some((l) => l.markup) && (cafe === 0 || cafe * 2 < typed.length)) return null;
  return typed.some((l) => l.type === 'fast_food') ? 'fastfood' : 'cafe';
}

type CategoryRow = { id: number; key: string | null; parentId: number | null; archived: boolean | null; deleted: boolean | null };
type ProductRow = { ntin: string; type: ProductType | null; status: string };

/**
 * The context from the rows the database holds. Archived and deleted categories are never guessed,
 * neither by a learned rule nor by a type; a type's archived subcategory gives way to its section.
 */
export function buildGuessContext(rows: {
  categories: CategoryRow[];
  rules: { key: string; categoryId: number }[];
  products: ProductRow[];
  storeBin: string | null;
  /** the lines of this place's receipts — saved ones and the one being guessed — to tell what it is */
  storeLines?: { ntin: string | null; nameRaw: string | null; markup?: boolean }[];
}): GuessContext {
  const closed = new Set(rows.categories.filter((c) => c.archived || c.deleted).map((c) => c.id));
  const active = new Set(rows.categories.filter((c) => !closed.has(c.id) && !(c.parentId != null && closed.has(c.parentId))).map((c) => c.id));
  const rules = new Map(rows.rules.filter((r) => active.has(r.categoryId)).map((r) => [r.key, r.categoryId]));
  const byKey = new Map(rows.categories.filter((c) => c.key && active.has(c.id)).map((c) => [c.key!, c.id]));
  const categoryOf = (key: string | null) => (key ? (byKey.get(key) ?? byKey.get(key.split('.')[0])) : undefined);
  // catalog cards and types the user picked (status 'user', keyed by NTIN or by `name:<raw line>`)
  const cardTypes = new Map(
    rows.products.filter((r) => (r.status === 'found' || r.status === 'user') && r.type).map((r) => [r.ntin, r.type!]),
  );
  const ctx: GuessContext = { rules, categoryOf, cardTypes, storeBin: rows.storeBin, venue: null };
  ctx.venue = rows.storeBin && rows.storeLines?.length
    ? venueOf(rows.storeLines.map((l) => ({ ntin: l.ntin, type: typeOfLine(ctx, l), markup: l.markup })))
    : null;
  return ctx;
}

export const normalizeName = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The keys of a product's own rules: its NTIN and its raw receipt line. */
export function productRuleKeys(item: { ntin: string | null; nameRaw: string | null }): string[] {
  const keys: string[] = [];
  if (item.ntin) keys.push(`ntin:${item.ntin}`);
  if (item.nameRaw) keys.push(`name:${normalizeName(item.nameRaw)}`);
  return keys;
}

/** A product's key in the products table: its NTIN, or its raw receipt line for items without one. */
export const productKey = (item: { ntin: string | null; nameRaw: string | null }) =>
  item.ntin ? item.ntin : `name:${normalizeName(item.nameRaw ?? '')}`;

// a café's add-on line under a drink: «-Без сиропа», «+Сироп ваниль» — not a product of its own
const ADD_ON = /^\s*[-+]/;

/**
 * The dictionary's type of a receipt line: the raw line and the cleaned name are read apart, each with its
 * own head and filling, and the surer one wins — the cleaned name has Kazakh words in Russian ("шырын" →
 * "сок"); glued together, the second name would read as the filling of the first.
 */
export function dictionaryType(raw: string): ProductType | null {
  if (ADD_ON.test(raw)) return null;
  const a = scoreType(raw);
  const b = scoreType(cleanItemName(raw).name);
  return (b && (!a || b.score >= a.score) ? b : a)?.type ?? null;
}

const cardType = (ctx: GuessContext, item: { ntin: string | null; nameRaw: string | null }) =>
  (item.ntin ? ctx.cardTypes.get(item.ntin) : undefined) ?? ctx.cardTypes.get(productKey({ ntin: null, nameRaw: item.nameRaw }));

/** A line's type: the catalog card's, else the dictionary's. */
const typeOfLine = (ctx: GuessContext, item: { ntin: string | null; nameRaw: string | null }) =>
  cardType(ctx, item) ?? dictionaryType(item.nameRaw ?? '');

// what a café's own category takes: food and drinks, and lines the dictionary does not know; a carrier
// bag or a souvenir keeps its type's category
const goesToVenue = (type: ProductType | null) => !type || ['food', 'cafe'].includes(typeCategory(type)!.split('.')[0]);

/**
 * Learned product rule → explicit store rule → the place's kind (a café) → the user's rule for the
 * product's type → the type's default category. The type comes from the national catalog's card or,
 * without one, from the dictionary over the raw and the cleaned name.
 */
export function guessItem(ctx: GuessContext, item: { ntin: string | null; nameRaw: string | null }): ItemGuess {
  const fromCard = cardType(ctx, item);
  const type = fromCard ?? dictionaryType(item.nameRaw ?? '');
  const auto: GuessSource = fromCard ? 'catalog' : 'dict';
  for (const key of productRuleKeys(item)) {
    const id = ctx.rules.get(key);
    if (id) return { categoryId: id, categorySource: 'rule', type };
  }
  const storeCategory = ctx.storeBin ? ctx.rules.get(`bin:${ctx.storeBin}`) : undefined;
  if (storeCategory) return { categoryId: storeCategory, categorySource: 'store', type };
  const venueCategory = ctx.venue && goesToVenue(type) ? ctx.categoryOf(VENUE_CATEGORY[ctx.venue]) : undefined;
  if (venueCategory) return { categoryId: venueCategory, categorySource: 'store', type };
  if (!type) return { categoryId: null, categorySource: null, type: null };
  const byType = ctx.rules.get(`type:${type}`);
  if (byType) return { categoryId: byType, categorySource: 'rule', type };
  const id = ctx.categoryOf(typeCategory(type));
  return id ? { categoryId: id, categorySource: auto, type } : { categoryId: null, categorySource: null, type };
}
