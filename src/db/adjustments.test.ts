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
