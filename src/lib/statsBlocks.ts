/** Every block the Stats tab can show. */
export const STATS_BLOCKS = ['overview', 'trend', 'categories', 'stores', 'products', 'tags', 'places', 'biggest', 'weekdays'] as const;

export type StatsBlock = (typeof STATS_BLOCKS)[number];

export const DEFAULT_STATS_BLOCKS: StatsBlock[] = ['overview', 'trend', 'categories', 'stores', 'products', 'tags'];
