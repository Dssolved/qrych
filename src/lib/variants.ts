import { type DayCardVariant, useSettings } from './settings';

// Design variants still being compared on the phone. QRych Dev switches them in Settings → dev;
// the real app always uses RELEASE. Once one is chosen, the rest are removed (with this file, if empty).

export const DAY_CARD_VARIANTS: DayCardVariant[] = ['inset', 'outline', 'tone'];

const RELEASE_DAY_CARD: DayCardVariant = 'inset';

export function useDayCard(): DayCardVariant {
  const { dayCard } = useSettings();
  return __DEV__ ? dayCard : RELEASE_DAY_CARD;
}
