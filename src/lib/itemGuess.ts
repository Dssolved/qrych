// Which category a receipt item gets, as a pure function over what the database knows: the app builds
// the context from SQLite (src/db/autocat.ts makeGuesser), the measurement script from a backup
// (scripts/eval-autocat.mjs), so both run the same rules (DECISIONS «Автокатегории: Нацкаталог и типы
// товара», «Раскладка: пока без внешней модели»). Relative imports only: the script loads it without Metro.

import { scoreType } from './autocat';
import { cleanItemName } from './itemName';
import { type ProductType, typeCategory } from './productTypes';
import { findSimilar, nameWords, type Taught } from './similar';

/** Where an automatic guess came from (a subset of the items' category_source). */
export type GuessSource = 'rule' | 'store' | 'catalog' | 'dict' | 'similar';

export type ItemGuess = { categoryId: number | null; categorySource: GuessSource | null; type: ProductType | null };

export type GuessContext = {
  /** category rules of categories that can be picked: `ntin:`, `name:`, `bin:`, `type:` → category id */
  rules: Map<string, number>;
  /** a built-in category key → the id of that category, of its section when it is archived or deleted, else of «Другое» */
  categoryOf: (key: string | null) => number | undefined;
  /** catalog cards' and the user's types, keyed by NTIN or by `name:<raw line>` */
  cardTypes: Map<string, ProductType>;
  /** the receipt's store BIN */
  storeBin: string | null;
  /** products the person taught (a product rule), for «похожие из истории» (src/lib/similar.ts) */
  taught: Taught[];
};

type CategoryRow = { id: number; key: string | null; parentId: number | null; archived: boolean | null; deleted: boolean | null };

/**
 * A template key's category among the active ones, else its section where it stands now (a subcategory moved
 * under another section takes its types there), else the template's section, else «Другое»: a type always
 * has somewhere to go (docs/CATEGORIES.md, rule 2).
 */
export function makeAddressOf(categories: Pick<CategoryRow, 'id' | 'key' | 'parentId'>[], active: Set<number>) {
  const byKey = new Map(categories.filter((c) => c.key).map((c) => [c.key!, c]));
  const live = (id: number | null | undefined) => (id != null && active.has(id) ? id : undefined);
  return (key: string | null): number | undefined => {
    if (!key) return undefined;
    const own = byKey.get(key);
    return live(own?.id) ?? live(own?.parentId) ?? live(byKey.get(key.split('.')[0])?.id) ?? live(byKey.get('other')?.id);
  };
}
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
  /** receipt lines with a product rule: their names teach «похожие» */
  taughtLines?: { ntin: string | null; nameRaw: string | null }[];
}): GuessContext {
  const closed = new Set(rows.categories.filter((c) => c.archived || c.deleted).map((c) => c.id));
  const active = new Set(rows.categories.filter((c) => !closed.has(c.id) && !(c.parentId != null && closed.has(c.parentId))).map((c) => c.id));
  const rules = new Map(rows.rules.filter((r) => active.has(r.categoryId)).map((r) => [r.key, r.categoryId]));
  const categoryOf = makeAddressOf(rows.categories, active);
  // catalog cards and types the user picked (status 'user', keyed by NTIN or by `name:<raw line>`)
  const cardTypes = new Map(
    rows.products.filter((r) => (r.status === 'found' || r.status === 'user') && r.type).map((r) => [r.ntin, r.type!]),
  );
  // one per taught name: the category its rule points to now (an archived one teaches nothing)
  const taught = new Map<string, Taught>();
  for (const line of rows.taughtLines ?? []) {
    const keys = productRuleKeys(line);
    const categoryId = keys.map((k) => rules.get(k)).find((id) => id != null);
    const words = nameWords(line.nameRaw ?? '');
    const id = [...words].sort().join(' ');
    if (categoryId != null && words.size && !taught.has(id)) taught.set(id, { words, categoryId, keys });
  }
  return { rules, categoryOf, cardTypes, storeBin: rows.storeBin, taught: [...taught.values()] };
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

/** A café's add-on line: it goes where the line above it went, having no type of its own. */
export const isAddOn = (raw: string | null) => ADD_ON.test(raw ?? '');

/**
 * The guess of an add-on line: the category of the line above it. A category picked by hand becomes a
 * rule here, so the add-on still follows when that line is moved again.
 */
export function addOnGuess(above: { categoryId: number | null; categorySource: string | null } | null): ItemGuess {
  if (above?.categoryId == null) return { categoryId: null, categorySource: null, type: null };
  const source = (['dict', 'catalog', 'store', 'similar'] as const).find((s) => s === above.categorySource) ?? 'rule';
  return { categoryId: above.categoryId, categorySource: source, type: null };
}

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

/**
 * Learned product rule → explicit store rule → a taught product the name holds (strong) → the user's rule for the product's type → the type's
 * default category. The type comes from the national catalog's card or, without one, from the
 * dictionary over the raw and the cleaned name.
 */
export function guessItem(ctx: GuessContext, item: { ntin: string | null; nameRaw: string | null }): ItemGuess {
  const fromCard = (item.ntin ? ctx.cardTypes.get(item.ntin) : undefined) ?? ctx.cardTypes.get(productKey({ ntin: null, nameRaw: item.nameRaw }));
  const raw = item.nameRaw ?? '';
  const type = fromCard ?? dictionaryType(raw);
  const auto: GuessSource = fromCard ? 'catalog' : 'dict';
  for (const key of productRuleKeys(item)) {
    const id = ctx.rules.get(key);
    if (id) return { categoryId: id, categorySource: 'rule', type };
  }
  const storeCategory = ctx.storeBin ? ctx.rules.get(`bin:${ctx.storeBin}`) : undefined;
  if (storeCategory) return { categoryId: storeCategory, categorySource: 'store', type };
  // a taught product inside the name — never above the catalog, which knows the product by its code
  const similar = !fromCard && ctx.taught.length ? findSimilar(nameWords(raw), productRuleKeys(item), ctx.taught) : null;
  if (similar?.strong || (similar && !type)) return { categoryId: similar.categoryId, categorySource: 'similar', type };
  if (!type) return { categoryId: null, categorySource: null, type: null };
  const byType = ctx.rules.get(`type:${type}`);
  if (byType) return { categoryId: byType, categorySource: 'rule', type };
  const id = ctx.categoryOf(typeCategory(type));
  return id ? { categoryId: id, categorySource: auto, type } : { categoryId: null, categorySource: null, type };
}
