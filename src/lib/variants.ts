import { type DayTotalVariant, useSettings } from './settings';

// Design variants still being compared on the phone. QRych Dev switches them in Settings → dev;
// the real app always uses the release one. Once one is chosen, remove the rest and this file.

export const DAY_TOTAL_VARIANTS: DayTotalVariant[] = ['aligned', 'pill', 'line', 'edge', 'small'];

const RELEASE_DAY_TOTAL: DayTotalVariant = 'aligned';

export function useDayTotal(): DayTotalVariant {
  const { dayTotal } = useSettings();
  return __DEV__ ? dayTotal : RELEASE_DAY_TOTAL;
}
