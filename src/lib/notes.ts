// Comment and tag suggestions for the add screen. Tags are a field of their own; a "#word" written in an
// old comment stays plain text.

/** A tag as stored: lowercase, no "#", no surrounding spaces or commas. */
export const normalizeTag = (raw: string) => raw.trim().replace(/^#+/, '').replace(/,+$/, '').trim().toLowerCase();

export type NoteUse = { note: string; categoryId: number | null; count: number; last: string };

/**
 * Past comments worth suggesting: the picked category's first, then the rest; within that, by how often
 * and how recently they were written. With a query, only comments containing it (word starts first).
 */
export function suggestNotes(history: NoteUse[], opts: { query: string; categoryId: number | null; limit: number }): string[] {
  const q = opts.query.trim().toLowerCase();
  const byNote = new Map<string, { sameCategory: boolean; count: number; last: string }>();
  for (const h of history) {
    const note = h.note.trim();
    if (!note) continue;
    const prev = byNote.get(note) ?? { sameCategory: false, count: 0, last: '' };
    byNote.set(note, {
      sameCategory: prev.sameCategory || (opts.categoryId != null && h.categoryId === opts.categoryId),
      count: prev.count + h.count,
      last: h.last > prev.last ? h.last : prev.last,
    });
  }
  const scored = [...byNote].flatMap(([note, u]) => {
    const lower = note.toLowerCase();
    if (q && (lower === q || !lower.includes(q))) return [];
    const wordStart = !q || lower.startsWith(q) || lower.includes(` ${q}`);
    return [{ note, rank: [u.sameCategory ? 1 : 0, wordStart ? 1 : 0, u.count, u.last] as const }];
  });
  scored.sort((a, b) => {
    for (let i = 0; i < 4; i++) {
      if (a.rank[i] !== b.rank[i]) return a.rank[i] > b.rank[i] ? -1 : 1;
    }
    return 0;
  });
  // without a query only comments of this category are suggested, others would be noise
  return scored.filter((s) => q || s.rank[0]).slice(0, opts.limit).map((s) => s.note);
}

/** The tag being typed goes in too, when Save comes before it was added. */
export function withDraftTag(tags: string[], draft: string): string[] {
  const tag = normalizeTag(draft);
  return tag && !tags.includes(tag) ? [...tags, tag] : tags;
}

/** Every known tag with its number of operations: the user's order first, then the most used and most recent. */
export function tagStats(uses: { tags: string[]; last: string }[], order: string[] = []): { tag: string; count: number }[] {
  const stats = new Map<string, { count: number; last: string }>();
  for (const { tags, last } of uses) {
    for (const tag of tags) {
      const prev = stats.get(tag) ?? { count: 0, last: '' };
      stats.set(tag, { count: prev.count + 1, last: last > prev.last ? last : prev.last });
    }
  }
  const place = (tag: string) => {
    const i = order.indexOf(tag);
    return i < 0 ? order.length : i;
  };
  return [...stats]
    .sort(([ta, a], [tb, b]) => place(ta) - place(tb) || b.count - a.count || (b.last > a.last ? 1 : b.last < a.last ? -1 : 0))
    .map(([tag, { count }]) => ({ tag, count }));
}

/** Known tags matching what's typed, in the order of tagStats. */
export function suggestTags(uses: { tags: string[]; last: string }[], query: string, limit: number, order: string[] = []): string[] {
  return tagStats(uses, order)
    .map((x) => x.tag)
    .filter((tag) => tag.startsWith(query) && tag !== query)
    .slice(0, limit);
}
