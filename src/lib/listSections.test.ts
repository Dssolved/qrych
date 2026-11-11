import { describe, expect, it } from 'vitest';

import type { Transaction } from '@/db/schema';

import { buildSections, listItems } from './listSections';

const cats = {
  fullName: (id: number | null | undefined) => (id == null ? 'Без категории' : `cat${id}`),
  icon: () => '🛒',
  colorKey: () => null,
};

let nextId = 1;
function tx(occurredAt: string, total: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    id: nextId++,
    occurredAt,
    total,
    kind: 'expense',
    source: 'manual',
    status: 'ok',
    storeName: null,
    note: null,
    ...extra,
  } as Transaction;
}

describe('day sections', () => {
  it('sums spending and income per day and per month', () => {
    const { sections, expense, income } = buildSections(
      [
        tx('2026-11-02T18:00:00', 5_000_00),
        tx('2026-11-02T12:00:00', 150_000_00, { kind: 'income' }),
        tx('2026-11-02T09:00:00', 1_200_50),
        tx('2026-11-01T10:00:00', 300_00),
      ],
      [],
      cats,
      'Чек',
    );
    expect(sections.map((s) => [s.day, s.expense, s.income, s.data.length])).toEqual([
      ['2026-11-02', 6_200_50, 150_000_00, 3],
      ['2026-11-01', 300_00, 0, 1],
    ]);
    expect(expense).toBe(6_500_50);
    expect(income).toBe(150_000_00);
  });

  it('a pending receipt counts with its QR total, a failed one does not', () => {
    const { sections, expense } = buildSections(
      [
        tx('2026-11-03T10:00:00', 2_000_00, { source: 'qr', status: 'pending' }),
        tx('2026-11-03T09:00:00', 9_999_00, { source: 'qr', status: 'error' }),
      ],
      [],
      cats,
      'Чек',
    );
    expect(sections[0]).toMatchObject({ expense: 2_000_00, income: 0 });
    expect(expense).toBe(2_000_00);
    expect(sections[0].data[0].title).toBe('Чек');
  });

  it('a receipt of an unknown OFD and an unreadable one count with their QR total (R6)', () => {
    const { sections, expense } = buildSections(
      [
        tx('2026-11-03T10:00:00', 5_300_00, { source: 'qr', status: 'error', lastError: 'unsupportedHost|check.example-ofd.kz' }),
        tx('2026-11-03T09:00:00', 1_000_00, { source: 'qr', status: 'error', lastError: 'badFormat|TypeError' }),
        tx('2026-11-03T08:00:00', 9_999_00, { source: 'qr', status: 'error', lastError: 'notReceipt' }),
      ],
      [],
      cats,
      'Чек',
    );
    expect(sections[0].expense).toBe(6_300_00);
    expect(expense).toBe(6_300_00);
  });

  it('a day with only income has no spending', () => {
    const { sections } = buildSections([tx('2026-11-05T10:00:00', 1_000_00, { kind: 'income' })], [], cats, 'Чек');
    expect(sections[0]).toMatchObject({ expense: 0, income: 1_000_00 });
  });
});

describe('sticky list items', () => {
  it('each day is a sticky header followed by one card', () => {
    const { sections } = buildSections(
      [tx('2026-11-02T18:00:00', 100), tx('2026-11-02T09:00:00', 200), tx('2026-11-01T10:00:00', 300)],
      [],
      cats,
      'Чек',
    );
    const { items, sticky } = listItems(sections);
    expect(items.map((i) => i.key)).toEqual(['h2026-11-02', 'c2026-11-02', 'h2026-11-01', 'c2026-11-01']);
    expect(sticky).toEqual([0, 2]);
    expect(items[1].day.data).toHaveLength(2);
  });

  it('an empty month has no items', () => {
    expect(listItems([])).toEqual({ items: [], sticky: [] });
  });
});
