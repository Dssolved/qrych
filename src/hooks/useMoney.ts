import { useCallback } from 'react';

import { formatMoney } from '@/lib/money';
import { useAmountsHidden } from '@/lib/settings';

/**
 * formatMoney that respects "hide amounts": every screen that shows sums (list, stats, receipt,
 * category) formats through it. Entering an amount (add.tsx) keeps plain formatMoney.
 */
export function useMoney() {
  const hidden = useAmountsHidden();
  return useCallback(
    (tiyn: number, opts: { sign?: boolean; currency?: boolean } = {}) => formatMoney(tiyn, { ...opts, hidden }),
    [hidden],
  );
}
