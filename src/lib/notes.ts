// Comment suggestions and #hashtags for the add screen. Tags live inside comments ("ужин #поездка"):
// no separate table, they're read back from the saved comments.

// letters (Latin, Cyrillic, Kazakh), digits, "_" and "-"; spelled out instead of \p{L} to be safe on Hermes
const TAG_CHAR = '0-9A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі_\\-';
const TAG_RE = new RegExp(`#[${TAG_CHAR}]+`, 'g');
const TRAILING_TAG_RE = new RegExp(`(?:^|\\s)#([${TAG_CHAR}]*)$`);

/** Tags of a comment, lowercased and without "#": "Ужин #Поездка #поездка" → ["поездка"] */
export function extractTags(note: string): string[] {
  return [...new Set((note.match(TAG_RE) ?? []).map((t) => t.slice(1).toLowerCase()))];
}

/** The tag being typed at the end of the text ("ужин #по" → "по", "ужин #" → ""), or null when none. */
export function typedTag(text: string): string | null {
  const m = text.match(TRAILING_TAG_RE);
  return m ? m[1].toLowerCase() : null;
}

/** Replaces the tag being typed at the end with the full one: ("ужин #по", "поездка") → "ужин #поездка " */
export function completeTag(text: string, tag: string): string {
  return text.replace(new RegExp(`#[${TAG_CHAR}]*$`), `#${tag} `);
}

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

/** Known tags matching what's typed after "#", most used and most recent first. */
export function suggestTags(notes: { note: string; last: string }[], query: string, limit: number): string[] {
  const stats = new Map<string, { count: number; last: string }>();
  for (const { note, last } of notes) {
    for (const tag of extractTags(note)) {
      const prev = stats.get(tag) ?? { count: 0, last: '' };
      stats.set(tag, { count: prev.count + 1, last: last > prev.last ? last : prev.last });
    }
  }
  return [...stats]
    .filter(([tag]) => tag.startsWith(query) && tag !== query)
    .sort(([, a], [, b]) => b.count - a.count || (b.last > a.last ? 1 : b.last < a.last ? -1 : 0))
    .slice(0, limit)
    .map(([tag]) => tag);
}
