import { describe, expect, it } from 'vitest';

import { measureOf, type ProductRow, priceTrend, purchasesOf, sizeOf, storePrices } from './productPrices';

const row = (tx: number, day: string, store: string, sum: number, more: Partial<ProductRow> = {}): ProductRow => ({
  transactionId: tx,
  occurredAt: `2026-11-${day}T10:00:00`,
  storeName: store,
  // in tenge here, tiyn in the row
  sum: sum * 100,
  quantity: 1,
  unit: 'шт',
  name: 'Печенье овсяное 350 г',
  nameRaw: null,
  refundOf: null,
  ...more,
});

describe('size from the name', () => {
  it('grams, kilos, millilitres, litres; a comma or a point', () => {
    expect(sizeOf('Ветчина итал. 500 г')).toEqual({ amount: 0.5, per: 'kg' });
    expect(sizeOf('Eclipse лес.яго. 13,6 г')).toEqual({ amount: 0.0136, per: 'kg' });
    expect(sizeOf('Coca Cola Zero 250 ML')).toEqual({ amount: 0.25, per: 'l' });
    expect(sizeOf('Сүт 2,5% 1л')).toEqual({ amount: 1, per: 'l' });
    expect(sizeOf('Мука 2кг')).toEqual({ amount: 2, per: 'kg' });
    expect(sizeOf('Dirol xxl 19гр')).toEqual({ amount: 0.019, per: 'kg' });
  });

  it('no size, or letters right after the number, are none', () => {
    expect(sizeOf('Номад Воппер')).toBeNull();
    expect(sizeOf('Пакет 5 гривен')).toBeNull();
  });
});

describe('prices', () => {
  it('one piece each time, oldest first; two lines of a receipt are one purchase; money given back is none', () => {
    const rows = [
      row(3, '15', 'Magnum', 1200, { quantity: 2 }),
      row(2, '10', 'Small', 575),
      row(2, '10', 'Small', 575),
      row(9, '11', 'Small', -575, { refundOf: 2 }),
      row(1, '05', 'Small', 550),
    ];
    expect(purchasesOf(rows).map((p) => [p.id, p.store, p.price])).toEqual([
      [1, 'Small', 55000],
      [2, 'Small', 57500],
      [3, 'Magnum', 60000],
    ]);
  });

  it('a kilo: by weight the price itself, a piece by its size', () => {
    expect(measureOf([row(1, '05', 'S', 690, { quantity: 0.535, unit: 'кг', name: 'Яблоки' })])).toEqual({ per: 'kg', factor: 1 });
    expect(measureOf([row(1, '05', 'S', 575)])?.per).toBe('kg');
    expect(Math.round(575 * measureOf([row(1, '05', 'S', 575)])!.factor)).toBe(1643);
    expect(measureOf([row(1, '05', 'S', 575, { name: 'Номад Воппер' })])).toBeNull();
  });

  it('whole tenge: tiyn left by a discount spread over the lines are no change of price', () => {
    expect(purchasesOf([row(1, '05', 'S', 575.05), row(2, '06', 'S', 575)]).map((p) => p.price)).toEqual([57500, 57500]);
  });

  it('the trend: first, latest, lowest, highest, change', () => {
    const p = purchasesOf([row(1, '05', 'S', 500), row(2, '10', 'S', 450), row(3, '15', 'S', 550)]);
    expect(priceTrend(p)).toEqual({ first: 50000, last: 55000, min: 45000, max: 55000, change: 0.1 });
    expect(priceTrend(p.slice(0, 1))?.change).toBeNull();
  });

  it('stores: the latest price at each, the cheapest first, how much dearer the rest', () => {
    const p = purchasesOf([row(1, '01', 'Magnum', 700), row(2, '05', 'Small', 575), row(3, '10', 'Magnum', 500), row(4, '12', 'Astore', 600)]);
    expect(storePrices(p).map((s) => [s.store, s.price, s.times, Math.round(s.over * 100)])).toEqual([
      ['Magnum', 50000, 2, 0],
      ['Small', 57500, 1, 15],
      ['Astore', 60000, 1, 20],
    ]);
  });
});
