// What a place's page says about going there (ROADMAP wave 6, step 3): the average receipt, how often,
// when last, what is bought there most. Pure: the rows are a place's items (db/analytics sliceItems).

export type PlaceRow = {
  transactionId: number;
  occurredAt: string;
  sum: number;
  refundOf: number | null;
  source: string;
  ntin: string | null;
  nameRaw: string | null;
  name: string;
  categoryId: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dayStart = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).getTime();

/** Visits — operations there, money given back for a purchase is none — the newest first. */
export function visitsOf(rows: PlaceRow[]): { id: number; at: string }[] {
  const seen = new Map<number, string>();
  for (const r of rows) if (r.refundOf == null && !seen.has(r.transactionId)) seen.set(r.transactionId, r.occurredAt);
  return [...seen].map(([id, at]) => ({ id, at })).sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * How a place is gone to (or a product bought): visits, the average receipt (what was paid, money given back
 * included, per visit), the days between visits on average (null with fewer than two) — over the rows of a
 * period; and the days since the last visit — over all of them (`ever`, the period's rows when not given).
 */
export function placeHabits(rows: PlaceRow[], today: Date, ever: PlaceRow[] = rows) {
  const visits = visitsOf(rows);
  const total = rows.reduce((sum, r) => sum + r.sum, 0);
  const average = visits.length ? Math.round(total / visits.length) : null;
  const days = new Set(visits.map((v) => v.at.slice(0, 10)));
  // two visits on one day are one trip for «how often»
  const span = visits.length ? (dayStart(visits[0].at) - dayStart(visits[visits.length - 1].at)) / DAY_MS : 0;
  const every = days.size >= 2 ? Math.max(1, Math.round(span / (days.size - 1))) : null;
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const latest = visitsOf(ever)[0];
  const sinceLast = latest ? Math.max(0, Math.round((todayStart - dayStart(latest.at)) / DAY_MS)) : null;
  return { visits: visits.length, average, every, sinceLast };
}

/** What is bought there most — receipt lines only, the same product key as «Чаще всего покупаешь»: how many visits, then the sum. */
export function placeProducts(rows: PlaceRow[], limit = 5) {
  const products = new Map<string, { key: string; name: string; categoryId: number | null; last: string; sum: number; visits: Set<number> }>();
  for (const r of rows) {
    if (r.source !== 'qr' || r.refundOf != null) continue;
    const key = r.ntin ?? r.nameRaw ?? r.name;
    const prev = products.get(key);
    if (!prev) {
      products.set(key, { key, name: r.name, categoryId: r.categoryId, last: r.occurredAt, sum: r.sum, visits: new Set([r.transactionId]) });
      continue;
    }
    prev.sum += r.sum;
    prev.visits.add(r.transactionId);
    // the name and category of the latest purchase, as in «Чаще всего покупаешь»
    if (r.occurredAt > prev.last) Object.assign(prev, { name: r.name, categoryId: r.categoryId, last: r.occurredAt });
  }
  return [...products.values()]
    .map((p) => ({ key: p.key, name: p.name, categoryId: p.categoryId, sum: p.sum, times: p.visits.size }))
    .sort((a, b) => b.times - a.times || b.sum - a.sum)
    .slice(0, limit);
}
