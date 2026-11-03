// Month / period change (PeriodSwap). Two variants are compared in QRych Dev (Month anim · dev).

/** fade: the old one fades out, then the new one fades in with a short shift */
export const FADE_OUT = 90;
export const FADE_IN = 150;
export const FADE_SHIFT = 14;
/** page: both slide by the full width at once, no fade */
export const PAGE_DURATION = 240;

/** Direction from one month / period start ("YYYY-MM" or "YYYY-MM-DD") to another. */
export const direction = (from: string, to: string): -1 | 0 | 1 => (to > from ? 1 : to < from ? -1 : 0);
