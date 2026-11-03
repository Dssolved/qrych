import { useMemo } from 'react';

import { type DayCardVariant, type DayTotalVariant, useSettings } from './settings';

// Design variants still being compared on the phone. QRych Dev switches them in Settings → dev;
// the real app always uses RELEASE. Once one is chosen, the rest are removed (with this file, if empty).

export const DAY_CARD_VARIANTS: DayCardVariant[] = ['line', 'wash'];
export const DAY_TOTAL_VARIANTS: DayTotalVariant[] = ['beside', 'caption', 'footer'];

export type Variants = { dayCard: DayCardVariant; dayTotal: DayTotalVariant };

const RELEASE: Variants = { dayCard: 'line', dayTotal: 'beside' };

export function useVariants(): Variants {
  const { dayCard, dayTotal } = useSettings();
  // stable while nothing changes: the list re-renders its days only when a variant does
  const dev = useMemo(() => ({ dayCard, dayTotal }), [dayCard, dayTotal]);
  return __DEV__ ? dev : RELEASE;
}
