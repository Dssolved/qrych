import { type DayGroupVariant, type DayHeaderVariant, type SummaryVariant, useSettings } from './settings';

// Design variants still being compared on the phone (wave 2). QRych Dev switches them in
// Settings → dev; the real app always uses RELEASE. Once one is chosen, the rest are removed.

export const DAY_HEADER_VARIANTS: DayHeaderVariant[] = ['stack', 'tile'];
export const DAY_GROUP_VARIANTS: DayGroupVariant[] = ['card', 'divider', 'sticky'];
export const SUMMARY_VARIANTS: SummaryVariant[] = ['card', 'row'];

type Variants = { dayHeader: DayHeaderVariant; dayGroup: DayGroupVariant; summary: SummaryVariant };

const RELEASE: Variants = { dayHeader: 'stack', dayGroup: 'card', summary: 'card' };

export function useVariants(): Variants {
  const { dayHeader, dayGroup, summary } = useSettings();
  return __DEV__ ? { dayHeader, dayGroup, summary } : RELEASE;
}
