/// <reference types="node" />
// Discounts, markups and rounding of a receipt on a real SQLite: what is saved, and saved receipts made whole once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

const { sqlite, fake, db } = await vi.hoisted(async () => (await import('./testSqlite')).makeTestDb());
vi.mock('./client', () => ({ db, sqlite: fake }));
vi.mock('expo', () => ({}));
vi.mock('expo-modules-core', () => ({}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
vi.mock('expo-sharing', () => ({}));
vi.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => {} }));
const store = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: (k: string) => store.get(k) ?? null, setItemSync: (k: string, v: string) => void store.set(k, v) } }));
vi.mock('@/i18n', () => ({ default: { t: (k: string) => k }, i18n: { t: (k: string) => k }, useLocale: () => 'ru' }));
vi.mock('@/lib/kaspiNotifications', () => ({ drainCollected: () => [] }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0, useDbQuery: () => null }));

const r = await import('./repo');

// a made-up bakery receipt in the shape oofd gives: three items and a promotion of the whole receipt
const QR = 'http://consumer.oofd.kz?i=900100&f=010100000009&s=3015.00&t=20261113T162400';
const item = (name: string, sum: number) => ({ commodity: { name, quantity: 1, price: sum, sum, measureUnitCode: '796', ntin: '' }, itemType: 1, discount: null, markup: null });
const bakery = {
  orgTitle: 'ТОО "Пример выпечки"',
  orgId: '990140000009',
  ticket: {
    fiscalId: '900100',
    transactionDate: '2026-11-13T16:24:00',
    operationType: 2,
    totalSum: 3015,
    items: [item('Пирог мясной', 2000), item('Корзинка ягодная', 650), item('Ватрушка', 430), { commodity: null, itemType: 5, discount: { discount: true, name: 'Акция дня', sum: 65 }, markup: null }],
  },
};

const items = (id: number) =>
  (sqlite.prepare('SELECT name_raw n, sum, adjust, adjustments a FROM items WHERE transaction_id = ? ORDER BY position').all(id) as { n: string; sum: number; adjust: number; a: string | null }[]).map(
    (x) => ({ ...x, a: x.a ? JSON.parse(x.a) : null }),
  );
const tx = (id: number) => sqlite.prepare('SELECT total, last_error e FROM transactions WHERE id = ?').get(id) as { total: number; e: string | null };
const paid = (id: number) => items(id).reduce((a, x) => a + x.sum + x.adjust, 0);

let id: number;
beforeEach(async () => {
  sqlite.exec('DELETE FROM items; DELETE FROM transactions;');
  store.clear();
  id = r.saveReceiptFromQr(QR).id;
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify(bakery) }));
  await r.resolveReceipt(id);
});
afterEach(() => vi.unstubAllGlobals());

describe('a receipt with a discount', () => {
  it('is saved with each item its share: items keep shelf prices, they are paid the total', () => {
    const list = items(id);
    expect(list.map((x) => x.sum)).toEqual([200000, 65000, 43000]);
    expect(list.map((x) => x.adjust)).toEqual([-4221, -1372, -907]);
    expect(list[0].a).toEqual([{ kind: 'discount', name: 'Акция дня', sum: -4221 }]);
    expect(paid(id)).toBe(301500);
    expect(tx(id)).toEqual({ total: 301500, e: null });
  });
});

describe('saved receipts made whole once (settleSavedReceipts)', () => {
  const asBefore = () => sqlite.exec(`UPDATE items SET adjust = 0, adjustments = NULL; UPDATE transactions SET last_error = 'mismatch';`);

  it('gives the shares to a receipt saved before them, by its saved answer', () => {
    asBefore();
    r.settleSavedReceipts();
    expect(items(id).map((x) => x.adjust)).toEqual([-4221, -1372, -907]);
    expect(tx(id).e).toBeNull();
  });

  it('splits the difference of a receipt whose items were changed, as an unnamed line', () => {
    asBefore();
    // the 430 ₸ item removed before this version: its sum came off the total
    sqlite.exec(`DELETE FROM items WHERE name_raw = 'Ватрушка'; UPDATE transactions SET total = 258500;`);
    r.settleSavedReceipts();
    expect(paid(id)).toBe(258500);
    expect(items(id).flatMap((x) => x.a)).toEqual([
      { kind: 'discount', name: null, sum: -4906 },
      { kind: 'discount', name: null, sum: -1594 },
    ]);
    expect(tx(id).e).toBe('mismatch');
  });

  it('runs once per version, and again after a restore', () => {
    r.settleSavedReceipts();
    asBefore();
    r.settleSavedReceipts();
    expect(items(id).every((x) => x.adjust === 0)).toBe(true);
    r.refreshAfterRestore();
    expect(paid(id)).toBe(301500);
  });
});

describe('kopecks: changing the items of a receipt (deleteItem, setItemSum)', () => {
  const ids = () => (sqlite.prepare('SELECT id FROM items WHERE transaction_id = ? ORDER BY position').all(id) as { id: number }[]).map((x) => x.id);

  // a receipt rounded to tenge: a weighed item with tiyn, items 2 000 + 236,42 → total 2 236 ₸
  beforeEach(async () => {
    const weighed = {
      ...bakery,
      ticket: { ...bakery.ticket, totalSum: 2236, items: [item('Пирог мясной', 2000), { ...item('Лук', 236.42), commodity: { ...item('Лук', 236.42).commodity, quantity: 0.5 } }] },
    };
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify(weighed) }));
    sqlite.exec('DELETE FROM items; DELETE FROM transactions;');
    id = r.saveReceiptFromQr(QR).id;
    await r.resolveReceipt(id);
  });

  it('a whole total stays whole when an item with tiyn goes, and comes back as it was', () => {
    expect(tx(id).total).toBe(223600);
    expect(paid(id)).toBe(223600);
    const before = items(id);
    const undo = r.deleteItem(ids()[0]);
    // 236,42 ₸ left, with its share of the rounding: the total is a whole 236 ₸
    expect(tx(id).total).toBe(23600);
    expect(paid(id)).toBe(23600);
    undo();
    expect(tx(id).total).toBe(223600);
    expect(items(id)).toEqual(before);
  });

  it('a corrected price keeps the share and the whole total', () => {
    r.setItemSum(ids()[0], 150000);
    expect(tx(id).total).toBe(173600);
    expect(paid(id)).toBe(173600);
  });
});

describe('a discounted receipt loses an item', () => {
  it('its share goes with it: the total is what the others were paid', () => {
    const [first] = sqlite.prepare('SELECT id FROM items WHERE transaction_id = ? ORDER BY position').all(id) as { id: number }[];
    r.deleteItem(first.id);
    expect(tx(id).total).toBe(301500 - (200000 - 4221) - 21);
    expect(tx(id).total % 100).toBe(0);
    expect(paid(id)).toBe(tx(id).total);
  });
});

describe('a discounted receipt keeps fewer pieces of an item (setItemSum with a quantity)', () => {
  const row = (itemId: number) => sqlite.prepare('SELECT quantity q, price, sum, adjust, adjustments a FROM items WHERE id = ?').get(itemId) as { q: number; price: number; sum: number; adjust: number; a: string };

  it('one of two pieces: the unit price stays, the line, its discount and the total shrink', () => {
    const [first] = sqlite.prepare('SELECT id FROM items WHERE transaction_id = ? ORDER BY position').all(id) as { id: number }[];
    // the 2 000 ₸ line made two pieces of 1 000 ₸
    sqlite.prepare('UPDATE items SET quantity = 2, price = 100000 WHERE id = ?').run(first.id);
    r.setItemSum(first.id, 100000, 1);
    const now = row(first.id);
    expect(now).toMatchObject({ q: 1, price: 100000, sum: 100000 });
    // half the discount, and the rounding that keeps the total in whole tenge
    expect(JSON.parse(now.a)[0]).toEqual({ kind: 'discount', name: 'Акция дня', sum: -2110 });
    expect(tx(id).total).toBe(paid(id));
    expect(tx(id).total).toBe(203600);
  });

  it('the same quantity and sum change nothing', () => {
    const [first] = sqlite.prepare('SELECT id FROM items WHERE transaction_id = ? ORDER BY position').all(id) as { id: number }[];
    r.setItemSum(first.id, 200000, 1);
    expect(tx(id).total).toBe(301500);
  });
});

describe('stats read what was paid', () => {
  it('categories, tags and products of a discounted receipt add up to its total', async () => {
    const a = await import('./analytics');
    const { periodAt } = await import('@/lib/period');
    const month = periodAt('month', new Date(2026, 10, 13));
    sqlite.exec(`UPDATE items SET tags = '["пекарня"]'`);
    const cats = a.categorySums(month, 'expense').reduce((s, x) => s + x.sum, 0);
    expect(cats).toBe(a.periodTotal(month, 'expense'));
    expect(cats).toBe(301500);
    expect(a.tagSums(month, 'expense')).toEqual([{ tag: 'пекарня', sum: 301500, times: 1 }]);
    expect(a.topProducts(month).reduce((s, x) => s + x.sum, 0)).toBe(301500);
  });
});

describe('«usually by this day» reads only the days by it', () => {
  it('unitTotals and unitCategorySums with maxDay leave out the later days of each month', async () => {
    const a = await import('./analytics');
    sqlite.exec('DELETE FROM items; DELETE FROM transactions;');
    const cat = (sqlite.prepare(`SELECT id FROM categories WHERE kind = 'expense' AND parent_id IS NULL ORDER BY id LIMIT 1`).get() as { id: number }).id;
    const add = (day: string, tenge: number) =>
      r.saveManual({ kind: 'expense', amount: tenge * 100, categoryId: cat, note: null, store: null, counterparty: null, tags: [], occurredAt: `${day}T12:00:00` });
    add('2026-09-05', 1000);
    add('2026-09-14', 2000);
    add('2026-09-15', 4000);
    add('2026-10-30', 8000);
    const totals = a.unitTotals('2026-09-01', '2026-11-01', 'expense', 'month', 14);
    expect(totals).toEqual([{ unit: '2026-09', sum: 300000 }]);
    expect(a.unitCategorySums('2026-09-01', '2026-11-01', 'expense', 'month', undefined, 14)).toEqual([{ unit: '2026-09', categoryId: cat, sum: 300000 }]);
    expect(a.unitTotals('2026-09-01', '2026-11-01', 'expense', 'month').map((x) => x.sum)).toEqual([700000, 800000]);
  });
});

describe('«Чаще всего покупаешь» counts purchases', () => {
  it('one product on two lines of one receipt is one purchase', async () => {
    const a = await import('./analytics');
    const { periodAt } = await import('@/lib/period');
    sqlite.exec(`UPDATE items SET name_raw = 'Пирог мясной', name = 'Пирог мясной'`);
    const top = a.topProducts(periodAt('month', new Date(2026, 10, 13)));
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ name: 'Пирог мясной', times: 1, sum: 301500 });
  });
});
