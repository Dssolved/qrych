/** Every block the Stats tab can show. */
export const STATS_BLOCKS = ['overview', 'trend', 'categories', 'stores', 'products', 'tags', 'biggest', 'weekdays'] as const;

export type StatsBlock = (typeof STATS_BLOCKS)[number];

export const DEFAULT_STATS_BLOCKS: StatsBlock[] = ['overview', 'trend', 'categories', 'stores', 'products', 'tags'];

/**
 * The saved list as it is now: «Где» ('places') became one block with «Магазины» ('stores', 2026-11-16 —
 * DECISIONS «Магазин и место — одно»), so it takes the first of the two spots; ids no longer known are dropped.
 */
export function knownStatsBlocks(saved: unknown): StatsBlock[] {
  if (!Array.isArray(saved)) return DEFAULT_STATS_BLOCKS;
  const out: StatsBlock[] = [];
  for (const raw of saved) {
    const id = raw === 'places' ? 'stores' : raw;
    if ((STATS_BLOCKS as readonly unknown[]).includes(id) && !out.includes(id as StatsBlock)) out.push(id as StatsBlock);
  }
  return out;
}
