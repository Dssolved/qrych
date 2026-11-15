import { describe, expect, it } from 'vitest';

import { addShare, adjustmentLines, adjustOf, paidOf, settleReceipt, settleTotal, spread } from './adjust';

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe('spread', () => {
  it('splits in proportion to the sums, in whole tiyn that add up exactly', () => {
    // a 65 ₸ promotion over 2 000, 650 and 430 ₸
    const parts = spread([200000, 65000, 43000], -6500);
    expect(sum(parts)).toBe(-6500);
    expect(parts).toEqual([-4221, -1372, -907]);
  });

  it('gives the remainder to the largest fractions first', () => {
    expect(spread([1, 1, 1], 100)).toEqual([34, 33, 33]);
  });

  it('shares equally when every item is zero, and nothing when there is nothing to share', () => {
    expect(spread([0, 0], 101)).toEqual([51, 50]);
    expect(spread([500, 0], 0)).toEqual([0, 0]);
    expect(spread([], 100)).toEqual([]);
  });

  it('leaves a free item out', () => {
    expect(spread([79000, 129000, 0], 20800)).toEqual([7900, 12900, 0]);
  });
});

describe('addShare and the item columns', () => {
  it('merges one of the same kind and name and drops what came to zero', () => {
    let list = addShare(null, { kind: 'discount', name: 'Пятница', sum: -100 });
    list = addShare(list, { kind: 'discount', name: 'Пятница', sum: -50 });
    list = addShare(list, { kind: 'markup', name: null, sum: 30 });
    expect(list).toEqual([
      { kind: 'discount', name: 'Пятница', sum: -150 },
      { kind: 'markup', name: null, sum: 30 },
    ]);
    expect(addShare(list, { kind: 'markup', name: null, sum: -30 })).toEqual([{ kind: 'discount', name: 'Пятница', sum: -150 }]);
    expect(adjustOf(list)).toBe(-120);
    expect(paidOf({ sum: 1000, adjust: -120 })).toBe(880);
    expect(paidOf({ sum: 1000 })).toBe(1000);
  });
});

describe('settleReceipt', () => {
  it('splits a receipt-wide discount: the items are paid exactly the total', () => {
    const items = [{ sum: 200000 }, { sum: 65000 }, { sum: 43000 }];
    const r = settleReceipt(items, [{ kind: 'discount', name: 'Пятница', sum: -6500 }], 301500);
    expect(r.mismatch).toBe(false);
    expect(sum(r.items.map((it) => paidOf({ sum: it.sum, adjust: adjustOf(it.adjustments) })))).toBe(301500);
    expect(adjustmentLines(r.items)).toEqual([{ kind: 'discount', name: 'Пятница', sum: -6500 }]);
  });

  it('keeps an item its own markup', () => {
    const items = [{ sum: 339000, adjustments: [{ kind: 'markup' as const, name: null, sum: 33900 }] }];
    const r = settleReceipt(items, [], 372900);
    expect(r.mismatch).toBe(false);
    expect(r.items[0].adjustments).toEqual([{ kind: 'markup', name: null, sum: 33900 }]);
  });

  it('calls a small difference with tiyn rounding, and keeps it off the lines', () => {
    const r = settleReceipt([{ sum: 23642 }, { sum: 50000 }], [], 73600);
    expect(r.mismatch).toBe(false);
    expect(sum(r.items.map((it) => adjustOf(it.adjustments)))).toBe(-42);
    expect(r.items.flatMap((it) => it.adjustments).every((a) => a.kind === 'rounding')).toBe(true);
    expect(adjustmentLines(r.items)).toEqual([]);
  });

  it('splits an unexplained difference as an unnamed discount or markup and says so', () => {
    const lost = settleReceipt([{ sum: 79000 }, { sum: 129000 }], [], 228800);
    expect(lost.mismatch).toBe(true);
    expect(adjustmentLines(lost.items)).toEqual([{ kind: 'markup', name: null, sum: 20800 }]);
    const cheaper = settleReceipt([{ sum: 100000 }], [], 90000);
    expect(adjustmentLines(cheaper.items)).toEqual([{ kind: 'discount', name: null, sum: -10000 }]);
  });

  it('changes nothing when the items add up', () => {
    const r = settleReceipt([{ sum: 100000 }, { sum: 50000 }], [], 150000);
    expect(r).toEqual({ items: [{ sum: 100000, adjustments: [] }, { sum: 50000, adjustments: [] }], mismatch: false });
  });
});

describe('settleTotal', () => {
  it('rounds a whole total back to tenge into the largest item', () => {
    // a 3 ₸ item with tiyn removed from a receipt rounded to tenge
    const items = [{ sum: 100000, adjust: -2000, adjustments: [{ kind: 'discount' as const, name: 'A', sum: -2000 }] }, { sum: 23642, adjust: 0 }];
    const r = settleTotal(items, true);
    expect(r.total).toBe(121600);
    expect(r.fix).toEqual({ index: 0, adjustments: [{ kind: 'discount', name: 'A', sum: -2000 }, { kind: 'rounding', name: null, sum: -42 }] });
  });

  it('keeps an exact total exact and a whole one as it is', () => {
    expect(settleTotal([{ sum: 23642 }], false)).toEqual({ total: 23642, fix: null });
    expect(settleTotal([{ sum: 1000, adjust: -100 }], true)).toEqual({ total: 900, fix: null });
    expect(settleTotal([], true)).toEqual({ total: 0, fix: null });
  });
});

describe('rounding corrections OFD passes as discounts or markups', () => {
  it('are rounding, by name or by size, and stay off the lines', () => {
    const items = [{ sum: 120542 }, { sum: 98000, adjustments: [{ kind: 'markup' as const, name: 'Коррекция округления', sum: 7 }] }];
    const r = settleReceipt(items, [{ kind: 'discount', name: 'ROUND', sum: -42 }, { kind: 'discount', name: 'Акция', sum: -50 }], 218400);
    expect(r.items.flatMap((it) => it.adjustments).filter((a) => a.kind !== 'rounding').map((a) => a.name)).toEqual([]);
    // a 0,50 ₸ «promotion» on a receipt with tiyn is below what rounding can be: rounding too
    expect(adjustmentLines(r.items)).toEqual([]);
  });

  it('a real discount keeps its line', () => {
    const r = settleReceipt([{ sum: 100000 }], [{ kind: 'discount', name: 'Акция', sum: -5000 }], 95000);
    expect(adjustmentLines(r.items)).toEqual([{ kind: 'discount', name: 'Акция', sum: -5000 }]);
  });
});

describe('adjustmentLines', () => {
  it('folds rounding into the largest line: shelf prices and lines add up to the total on sight', () => {
    const items = [
      { adjustments: [{ kind: 'discount' as const, name: 'Пятница', sum: -4906 }, { kind: 'rounding' as const, name: null, sum: -7 }] },
      { adjustments: [{ kind: 'discount' as const, name: 'Пятница', sum: -687 }] },
    ];
    expect(adjustmentLines(items)).toEqual([{ kind: 'discount', name: 'Пятница', sum: -5600 }]);
  });
});
