// Search over the whole history (ROADMAP wave 8, DECISIONS «Поиск»): a text and six filters, matched item by
// item, so a word found in a receipt's line counts that line, not the whole receipt («молоко» in a 9 743 ₸
// receipt is 520 ₸). Pure: the rows come from db/search.ts, the category names from the screen.

/** One receipt line, manual entry or push as the search sees it: an item with its operation's fields. */
export type SearchRow = {
  itemId: number;
  transactionId: number;
  kind: 'expense' | 'income';
  source: string;
  occurredAt: string;
  storeName: string | null;
  note: string | null;
  counterparty: string | null;
  name: string;
  nameRaw: string | null;
  ntin: string | null;
  categoryId: number | null;
  tags: string[] | null;
  /** what the line was paid, its share of discounts included (tiyn) */
  sum: number;
  quantity: number;
  unit: string | null;
  price: number;
  /** the operation's total, for an amount typed into the search (tiyn) */
  total: number;
};

export type SearchFilters = {
  /** half-open day range ["YYYY-MM-DD", "YYYY-MM-DD"); null — all time */
  period: { start: string; end: string; kind?: 'week' | 'month' | 'year' | 'custom' } | null;
  /** null — both */
  kind: 'expense' | 'income' | null;
  /** chosen categories; a section takes its subcategories with it (expanded by the caller) */
  categories: number[];
  places: string[];
  tags: string[];
  /** an operation's found sum, tiyn; null — no bound */
  min: number | null;
  max: number | null;
};

export const NO_FILTERS: SearchFilters = { period: null, kind: null, categories: [], places: [], tags: [], min: null, max: null };

export const hasFilters = (f: SearchFilters) =>
  f.period != null || f.kind != null || f.categories.length > 0 || f.places.length > 0 || f.tags.length > 0 || f.min != null || f.max != null;

/** Lower case, «ё» as «е»: how every text is compared. */
export const normalize = (text: string) => text.toLowerCase().replace(/ё/g, 'е');

/** The words of a text, normalized; a word is letters and digits («2,5%» gives «2» and «5»). */
export const wordsOf = (text: string | null | undefined): string[] => (text ? normalize(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean) : []);

/** «12 000», «12000», «1500,50» → tiyn; anything else is not an amount. */
export function amountOf(query: string): number | null {
  const m = /^\s*(\d{1,3}(?:[\s ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*₸?\s*$/.exec(query);
  if (!m) return null;
  const whole = Number(m[1].replace(/[\s ]/g, ''));
  const cents = m[2] ? Number(m[2].padEnd(2, '0')) : 0;
  return whole * 100 + cents;
}

const startsAny = (words: string[], q: string) => words.some((w) => w.startsWith(q));

/** The words each row is found by, built once per data version. */
export type SearchIndex = {
  rows: SearchRow[];
  /** a line's own words: its name as cleaned and as on the receipt, its category, its tags */
  itemWords: string[][];
  /** its operation's words: store, note, who sent it */
  opWords: string[][];
};

export function buildIndex(rows: SearchRow[], categoryName: (id: number | null) => string): SearchIndex {
  const opCache = new Map<number, string[]>();
  return {
    rows,
    itemWords: rows.map((r) => [...wordsOf(r.name), ...wordsOf(r.nameRaw), ...wordsOf(categoryName(r.categoryId)), ...(r.tags ?? []).flatMap(wordsOf)]),
    opWords: rows.map((r) => {
      let words = opCache.get(r.transactionId);
      if (!words) {
        words = [...wordsOf(r.storeName), ...wordsOf(r.note), ...wordsOf(r.counterparty)];
        opCache.set(r.transactionId, words);
      }
      return words;
    }),
  };
}

/** An operation in the results: the lines that were found, their sum, and whether its own lines were what matched. */
export type FoundOperation = {
  transactionId: number;
  kind: 'expense' | 'income';
  occurredAt: string;
  /** the found lines, in receipt order */
  items: SearchRow[];
  /** their sum, tiyn (a refund for a purchase is below zero) */
  sum: number;
  /** a word was found in a line's name: the screen shows those lines under the operation */
  byItem: boolean;
};

export type SearchResult = {
  operations: FoundOperation[];
  expense: number;
  income: number;
};

/**
 * Every query word has to start a word of the line or of its operation; an amount («12 000») finds operations
 * of that total or lines of that sum, as well as the text. Filters: inside one — any of it, between them — all.
 */
export function search(index: SearchIndex, query: string, f: SearchFilters): SearchResult {
  const words = wordsOf(query);
  const amount = amountOf(query);
  const categories = f.categories.length ? new Set(f.categories) : null;
  const places = f.places.length ? new Set(f.places) : null;
  const tags = f.tags.length ? new Set(f.tags) : null;

  const byOp = new Map<number, FoundOperation>();
  index.rows.forEach((r, i) => {
    if (f.period && (r.occurredAt < f.period.start || r.occurredAt >= f.period.end)) return;
    if (f.kind && r.kind !== f.kind) return;
    if (categories && (r.categoryId == null || !categories.has(r.categoryId))) return;
    if (places && (r.storeName == null || !places.has(r.storeName))) return;
    if (tags && !r.tags?.some((tag) => tags.has(tag))) return;

    let byItem = false;
    if (words.length) {
      const own = index.itemWords[i];
      const op = index.opWords[i];
      const textHit = words.every((w) => startsAny(own, w) || startsAny(op, w));
      const amountHit = amount != null && (r.total === amount || r.sum === amount);
      if (!textHit && !amountHit) return;
      const nameWords = [...wordsOf(r.name), ...wordsOf(r.nameRaw)];
      byItem = textHit && words.some((w) => startsAny(nameWords, w) && !startsAny(op, w));
    }

    const found = byOp.get(r.transactionId) ?? { transactionId: r.transactionId, kind: r.kind, occurredAt: r.occurredAt, items: [], sum: 0, byItem: false };
    found.items.push(r);
    found.sum += r.sum;
    found.byItem ||= byItem;
    byOp.set(r.transactionId, found);
  });

  const operations = [...byOp.values()].filter((op) => (f.min == null || Math.abs(op.sum) >= f.min) && (f.max == null || Math.abs(op.sum) <= f.max));
  let expense = 0;
  let income = 0;
  for (const op of operations) {
    if (op.kind === 'income') income += op.sum;
    else expense += op.sum;
  }
  return { operations, expense, income };
}

/** Newest first, or the biggest first (by how much was found, not the receipt's total). */
export function sortOperations(ops: FoundOperation[], by: 'date' | 'sum'): FoundOperation[] {
  return [...ops].sort((a, b) =>
    by === 'sum' ? Math.abs(b.sum) - Math.abs(a.sum) || b.occurredAt.localeCompare(a.occurredAt) : b.occurredAt.localeCompare(a.occurredAt) || b.transactionId - a.transactionId,
  );
}

export type Suggestion =
  | { kind: 'category'; id: number; count: number }
  | { kind: 'place'; value: string; count: number }
  | { kind: 'tag'; value: string; count: number }
  | { kind: 'product'; key: string; name: string; categoryId: number | null; count: number };

/** How a product is counted: the same key as its own page (db/analytics productKey). */
const productKeyOf = (r: SearchRow) => r.ntin ?? r.nameRaw ?? r.name;

/**
 * What the typed text could be, from the person's own data: categories, places, tags (they become a filter)
 * and products (they open the product's page). Every query word has to start a word of it; the most used first,
 * a few of each kind.
 */
export function suggest(index: SearchIndex, query: string, categoryName: (id: number) => string, chosen: SearchFilters, perKind = 3): Suggestion[] {
  const words = wordsOf(query);
  if (!words.length || amountOf(query) != null) return [];
  const fits = (text: string) => {
    const own = wordsOf(text);
    return words.every((w) => startsAny(own, w));
  };

  const categories = new Map<number, number>();
  const places = new Map<string, number>();
  const tags = new Map<string, number>();
  const products = new Map<string, { name: string; categoryId: number | null; count: number }>();
  const seenOps = new Set<number>();
  for (const r of index.rows) {
    if (r.categoryId != null) categories.set(r.categoryId, (categories.get(r.categoryId) ?? 0) + 1);
    for (const tag of r.tags ?? []) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    if (r.storeName && !seenOps.has(r.transactionId)) {
      seenOps.add(r.transactionId);
      places.set(r.storeName, (places.get(r.storeName) ?? 0) + 1);
    }
    if (r.source === 'qr') {
      const key = productKeyOf(r);
      const prev = products.get(key);
      // rows come newest first: the name a product is shown by is its latest
      products.set(key, { name: prev?.name ?? r.name, categoryId: prev ? prev.categoryId : r.categoryId, count: (prev?.count ?? 0) + 1 });
    }
  }

  const top = <T extends { count: number }>(list: T[]) => list.sort((a, b) => b.count - a.count).slice(0, perKind);
  return [
    ...top([...categories].filter(([id]) => !chosen.categories.includes(id) && fits(categoryName(id))).map(([id, count]) => ({ kind: 'category' as const, id, count }))),
    ...top([...places].filter(([value]) => !chosen.places.includes(value) && fits(value)).map(([value, count]) => ({ kind: 'place' as const, value, count }))),
    ...top([...tags].filter(([value]) => !chosen.tags.includes(value) && fits(value)).map(([value, count]) => ({ kind: 'tag' as const, value, count }))),
    // a product opens its own page: one outside the chosen categories would lead away from what is filtered
    ...top([...products].filter(([, p]) => fits(p.name) && (!chosen.categories.length || (p.categoryId != null && chosen.categories.includes(p.categoryId)))).map(([key, p]) => ({ kind: 'product' as const, key, name: p.name, categoryId: p.categoryId, count: p.count }))),
  ];
}

/** Where in a name the query's words begin: [start, end) pairs, for drawing them in a stronger color. */
export function highlights(name: string, query: string): [number, number][] {
  const words = wordsOf(query);
  if (!words.length) return [];
  const text = normalize(name);
  const out: [number, number][] = [];
  const re = /[\p{L}\p{N}]+/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const w = words.filter((q) => m![0].startsWith(q)).sort((a, b) => b.length - a.length)[0];
    if (w) out.push([m.index, m.index + w.length]);
  }
  return out;
}
