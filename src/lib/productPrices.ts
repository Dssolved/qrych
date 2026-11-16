// What a product cost and where (ROADMAP wave 6, step 4): the price of one piece (or kilo) each time it was
// bought, the price of a kilo or a litre, how the price went, and the stores side by side. Pure: the rows are
// a product's receipt lines (db/analytics sliceItems).

export type ProductRow = {
  transactionId: number;
  occurredAt: string;
  storeName: string | null;
  /** what the line was paid, discounts included */
  sum: number;
  quantity: number;
  unit: string | null;
  name: string;
  nameRaw: string | null;
  refundOf: number | null;
};

/** How much of a kilo or a litre one piece is, from its name: «Ветчина 500 г» → 0.5 kg, «Coca Cola 250 ML» → 0.25 l. */
export function sizeOf(name: string): { amount: number; per: 'kg' | 'l' } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|kg|g|ml|l)(?![\p{L}])/iu.exec(name);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  if (!n) return null;
  const unit = m[2].toLowerCase();
  if (unit === 'кг' || unit === 'kg') return { amount: n, per: 'kg' };
  if (unit === 'г' || unit === 'гр' || unit === 'g') return { amount: n / 1000, per: 'kg' };
  if (unit === 'л' || unit === 'l') return { amount: n, per: 'l' };
  return { amount: n / 1000, per: 'l' };
}

/** A line sold by weight: its price is a kilo's. */
export const byWeight = (unit: string | null) => !!unit && /^(кг|kg)\.?$/i.test(unit.trim());

export type Purchase = { id: number; at: string; store: string | null; price: number; quantity: number };

/**
 * Every purchase, oldest first, at the price of one piece — or of a kilo, for goods by weight (the receipt's
 * own price). Two lines of one receipt are one purchase; money given back is none.
 */
export function purchasesOf(rows: ProductRow[]): Purchase[] {
  const by = new Map<number, { at: string; store: string | null; sum: number; quantity: number }>();
  for (const r of rows) {
    if (r.refundOf != null || r.quantity <= 0) continue;
    const prev = by.get(r.transactionId);
    by.set(r.transactionId, prev ? { ...prev, sum: prev.sum + r.sum, quantity: prev.quantity + r.quantity } : { at: r.occurredAt, store: r.storeName, sum: r.sum, quantity: r.quantity });
  }
  return [...by]
    // whole tenge: a discount spread over the lines leaves tiyn (575,05 ₸) that are no change of price
    .map(([id, p]) => ({ id, at: p.at, store: p.store, price: Math.round(p.sum / p.quantity / 100) * 100, quantity: p.quantity }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The price of a kilo or a litre: by weight it is the price itself; a piece needs its size in the name. */
export function measureOf(rows: ProductRow[]): { per: 'kg' | 'l'; factor: number } | null {
  const last = rows[0];
  if (!last) return null;
  if (byWeight(last.unit)) return { per: 'kg', factor: 1 };
  const size = sizeOf(last.name) ?? (last.nameRaw ? sizeOf(last.nameRaw) : null);
  return size ? { per: size.per, factor: 1 / size.amount } : null;
}

/** How the price went: the first and the latest, the lowest and the highest, the change in parts of one. */
export function priceTrend(purchases: Purchase[]) {
  if (!purchases.length) return null;
  const prices = purchases.map((p) => p.price);
  const first = prices[0];
  const last = prices[prices.length - 1];
  return { first, last, min: Math.min(...prices), max: Math.max(...prices), change: first > 0 && purchases.length > 1 ? (last - first) / first : null };
}

/**
 * The stores side by side: the latest price at each, how many times, the cheapest first; `over` — how much
 * dearer than the cheapest, in parts of one (0 for it).
 */
export function storePrices(purchases: Purchase[]) {
  const stores = new Map<string, { store: string; price: number; at: string; times: number }>();
  for (const p of purchases) {
    if (!p.store) continue;
    const prev = stores.get(p.store);
    // oldest first: the later purchase's price stays
    stores.set(p.store, { store: p.store, price: p.price, at: p.at, times: (prev?.times ?? 0) + 1 });
  }
  const list = [...stores.values()].sort((a, b) => a.price - b.price || b.times - a.times);
  const cheapest = list[0]?.price ?? 0;
  return list.map((s) => ({ ...s, over: cheapest > 0 ? (s.price - cheapest) / cheapest : 0 }));
}
