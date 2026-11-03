// "Where" suggestions on the manual entry: places where the picked category usually happens first
// («Такси» → «Яндекс Go»), then the rest, each group by how often and how recently.

export type StoreUse = { name: string; categoryId: number | null; count: number; last: string };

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
