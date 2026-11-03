import { describe, expect, it } from 'vitest';

import { amountsHidden, formatMoney as format } from './money';

// the app uses non-breaking spaces; compare with plain ones
const formatMoney = (...args: Parameters<typeof format>) => format(...args).replace(/\s/g, ' ');

describe('formatMoney', () => {
  it('formats tiyn', () => {
    expect(formatMoney(562400)).toBe('5 624 ₸');
    expect(formatMoney(29966)).toBe('299,66 ₸');
    expect(formatMoney(-150000)).toBe('−1 500 ₸');
    expect(formatMoney(150000, { sign: true })).toBe('+1 500 ₸');
  });

  it('hidden amounts all look the same, whatever the size or sign', () => {
    for (const n of [0, 100, -562400, 15_000_000_00]) {
      expect(formatMoney(n, { hidden: true, sign: true })).toBe('•••• ₸');
    }
    expect(formatMoney(562400, { hidden: true, currency: false })).toBe('••••');
  });
});

describe('amountsHidden', () => {
  it('hides only while the option is on', () => {
    expect(amountsHidden({ hideByTap: true, hideAmounts: true })).toBe(true);
    expect(amountsHidden({ hideByTap: true, hideAmounts: false })).toBe(false);
    // the option turned off shows amounts even if they were hidden
    expect(amountsHidden({ hideByTap: false, hideAmounts: true })).toBe(false);
  });
});
