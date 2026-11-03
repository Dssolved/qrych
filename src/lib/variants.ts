import { type DayHeaderVariant, type SummaryVariant, useSettings } from './settings';

// Design variants still being compared on the phone (wave 2). QRych Dev switches them in
// Settings → dev; the real app always uses RELEASE. Once one is chosen, the rest are removed.

export const DAY_HEADER_VARIANTS: DayHeaderVariant[] = ['stack', 'line', 'tile'];
export const SUMMARY_VARIANTS: SummaryVariant[] = ['card', 'row', 'bare'];

const RELEASE = { dayHeader: 'stack', summary: 'card' } as const satisfies {
  dayHeader: DayHeaderVariant;
  summary: SummaryVariant;
};

export function useVariants(): { dayHeader: DayHeaderVariant; summary: SummaryVariant } {
  const { dayHeader, summary } = useSettings();
  return __DEV__ ? { dayHeader, summary } : RELEASE;
}
