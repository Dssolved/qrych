// Suggestions on the manual entry, for "where", "who from" and tags: what goes with the picked category first
// («Такси» → «Яндекс Go»), then the rest, each group by how often and how recently.

/** The chips scroll sideways: a place not shown would look forgotten. */
export const SUGGESTIONS_LIMIT = 30;

export type StoreUse = { name: string; categoryId: number | null; count: number; last: string };

/** Adds the values saved by hand in settings: no operation has them yet, so they come last. */
export const withSaved = (uses: StoreUse[], saved: string[]): StoreUse[] => [...uses, ...saved.map((name) => ({ name, categoryId: null, count: 0, last: '' }))];

export function suggestStores(uses: StoreUse[], opts: { query: string; categoryId: number | null; limit: number }): string[] {
  const q = opts.query.trim().toLowerCase();
  const byName = new Map<string, { inCategory: number; count: number; last: string }>();
  for (const u of uses) {
    const name = u.name.trim();
    if (!name) continue;
    const prev = byName.get(name) ?? { inCategory: 0, count: 0, last: '' };
    byName.set(name, {
      inCategory: prev.inCategory + (opts.categoryId != null && u.categoryId === opts.categoryId ? u.count : 0),
      count: prev.count + u.count,
      last: u.last > prev.last ? u.last : prev.last,
    });
  }
  return [...byName.entries()]
    .filter(([name]) => !q || (name.toLowerCase().includes(q) && name.toLowerCase() !== q))
    .sort(([, a], [, b]) => b.inCategory - a.inCategory || b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, opts.limit)
    .map(([name]) => name);
}

/**
 * A store name short enough for one line of a banner: the quoted name when there is one
 * ('"MAGNUM CASH&CARRY" ЖАУАПКЕРШІЛІГІ … ФИЛИАЛЫ' → 'MAGNUM CASH&CARRY', 'ТОО "QSR"' → 'QSR'),
 * otherwise without the legal form. The case is kept: «QSR», «ASBC» are not words to capitalize.
 */
export function shortStoreName(name: string): string {
  const quoted = /["«“]([^"»”]+)["»”]/.exec(name)?.[1]?.trim();
  if (quoted) return quoted;
  return name.replace(/^(ТОО|ИП|АО|ЧП|ТОВАРИЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ)\s+/i, '').trim() || name;
}
