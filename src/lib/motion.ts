/** Month / period change (PeriodSwap): both slide by the full width at once. */
export const PAGE_DURATION = 240;

/** Direction from one month / period start ("YYYY-MM" or "YYYY-MM-DD") to another. */
export const direction = (from: string, to: string): -1 | 0 | 1 => (to > from ? 1 : to < from ? -1 : 0);
