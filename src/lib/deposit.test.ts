import { describe, expect, it } from 'vitest';

import { dayWeight, effectiveRate, monthInterest } from './deposit';

const T = 100; // tiyn in a tenge

describe('Kaspi deposit interest', () => {
  it("Kaspi's own example: 500 000 from 1 March, +200 000 on the 15th, +20 000 on the 21st → 7 207 ₸", () => {
    const moves = [
      { at: '2026-03-01T10:00:00', delta: 500000 * T },
      { at: '2026-03-15T12:00:00', delta: 200000 * T },
      { at: '2026-03-21T18:00:00', delta: 20000 * T },
    ];
    // looked at on 1 April: the balance is 720 000, the 31st is not counted
    expect(Math.round(monthInterest('2026-03', 1410, 720000 * T, moves) / T)).toBe(7207);
  });

  it('days to come stand at today\'s balance; a withdrawal lowers the forecast', () => {
    const moves = [{ at: '2026-11-01T00:00:00', delta: 1000000 * T }];
    const full = monthInterest('2026-12', 1410, 1000000 * T, moves);
    expect(full).toBe(Math.round((1000000 * T * 30 * 1410) / 10000 / 360));
    const withdrawn = monthInterest('2026-12', 1410, 900000 * T, [...moves, { at: '2026-12-10T12:00:00', delta: -100000 * T }]);
    // 9 days at a million, 21 at 900 000
    expect(withdrawn).toBe(Math.round(((1000000 * 9 + 900000 * 21) * T * 1410) / 10000 / 360));
  });

  it('February: the last day stands for the missing ones; a balance below zero earns nothing', () => {
    expect([1, 27, 28].map((d) => dayWeight(d, 28))).toEqual([1, 1, 3]);
    expect(dayWeight(29, 29)).toBe(2);
    expect(dayWeight(31, 31)).toBe(0);
    expect(monthInterest('2026-02', 1410, -500 * T, [])).toBe(0);
  });

  it('effective rate: 14,1% added monthly ≈ 15,05%', () => {
    expect(effectiveRate(1410)).toBe(1505);
  });
});
