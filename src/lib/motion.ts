/** How far a new month's content slides in (dp) and how long it takes (ms). */
export const PERIOD_SHIFT = 20;
export const PERIOD_DURATION = 200;

/** Direction from one month / period start ("YYYY-MM" or "YYYY-MM-DD") to another. */
export const direction = (from: string, to: string): -1 | 0 | 1 => (to > from ? 1 : to < from ? -1 : 0);
