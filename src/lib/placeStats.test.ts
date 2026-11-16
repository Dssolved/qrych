import { describe, expect, it } from 'vitest';

import { type PlaceRow, placeHabits, placeProducts } from './placeStats';

let id = 0;
const row = (tx: number, day: string, sum: number, more: Partial<PlaceRow> = {}): PlaceRow => ({
  transactionId: tx,
  occurredAt: `2026-11-${day}T10:00:00`,
  sum,
  refundOf: null,
  source: 'qr',
  ntin: null,
  nameRaw: `line ${++id}`,
  name: `line ${id}`,
  categoryId: 1,
  ...more,
});

describe('place habits', () => {
  const today = new Date(2026, 10, 16, 18, 0);

  it('the average receipt, every how many days, since the last visit', () => {
    const rows = [row(3, '15', 3000), row(3, '15', 1000), row(2, '09', 3000), row(1, '03', 5000)];
    expect(placeHabits(rows, today)).toEqual({ visits: 3, average: 4000, every: 6, sinceLast: 1 });
  });

  it('money given back is no visit, but lowers what was paid; two visits in a day are one trip', () => {
    const rows = [row(2, '10', 2000), row(9, '11', -1000, { refundOf: 2, source: 'kaspi' }), row(1, '10', 1000)];
    expect(placeHabits(rows, today)).toEqual({ visits: 2, average: 1000, every: null, sinceLast: 6 });
  });

  it('the last visit is over all time, the rest over the period', () => {
    const period = [row(2, '01', 1000)];
    const ever = [row(5, '14', 500), ...period];
    expect(placeHabits(period, today, ever)).toEqual({ visits: 1, average: 1000, every: null, sinceLast: 2 });
  });

  it('nothing there: no numbers', () => {
    expect(placeHabits([], today)).toEqual({ visits: 0, average: null, every: null, sinceLast: null });
  });
});

describe('what is bought there most', () => {
  it('by NTIN, else the raw line; by visits, then sum; the latest name', () => {
    const rows = [
      row(2, '10', 520, { ntin: '4600', name: 'Молоко 2,5%' }),
      row(2, '10', 200, { nameRaw: 'ХЛЕБ', name: 'Хлеб' }),
      row(1, '05', 500, { ntin: '4600', name: 'Молоко' }),
      row(1, '05', 900, { nameRaw: 'СЫР', name: 'Сыр' }),
      row(3, '06', 300, { source: 'manual', nameRaw: null, name: '' }),
    ];
    expect(placeProducts(rows).map((p) => [p.key, p.name, p.times, p.sum])).toEqual([
      ['4600', 'Молоко 2,5%', 2, 1020],
      ['СЫР', 'Сыр', 1, 900],
      ['ХЛЕБ', 'Хлеб', 1, 200],
    ]);
  });
});
