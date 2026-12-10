/// <reference types="node" />
// The repo and the analytics on a real SQLite: groups, tags on items, places. The app's driver runs over node:sqlite.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite/driver';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from './schema';

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys = ON;');
const isRead = (s: string) => /^\s*(select|with)|returning/i.test(s);
// a stand-in for expo-sqlite's database, only what drizzle calls
const fake: any = {
  execSync: (s: string) => sqlite.exec(s),
  prepareSync: (s: string) => {
    const st = sqlite.prepare(s);
    return {
      executeSync: (p: any[] = []) => {
        const rows = isRead(s) ? (st.all(...p) as any[]) : (st.run(...p), []);
        return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null, changes: 0, lastInsertRowId: 0 };
      },
      executeForRawResultSync: (p: any[] = []) => {
        st.setReturnArrays(true);
        const rows = isRead(s) ? (st.all(...p) as any[]) : (st.run(...p), []);
        st.setReturnArrays(false);
        return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null };
      },
      finalizeSync: () => {},
    };
  },
  withTransactionSync: (fn: () => void) => {
    sqlite.exec('BEGIN');
    try {
      fn();
      sqlite.exec('COMMIT');
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  },
};
const db = drizzle(fake, { schema });
vi.mock('./client', () => ({ db, sqlite: fake }));
vi.mock('expo', () => ({}));
vi.mock('expo-modules-core', () => ({}));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
vi.mock('expo-sharing', () => ({}));
vi.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => {} }));
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: () => null, setItemSync: () => {} } }));
// t shows the language it was asked for, so a test can tell which one a text came in
const t = (k: string, o?: { lng?: string }) => (o?.lng ? `${o.lng}:${k}` : k);
vi.mock('@/i18n', () => ({
  default: { t, language: 'en' },
  i18n: { t },
  resolveLang: (pref: string) => (pref === 'system' ? 'ru' : pref),
  useLocale: () => 'ru',
}));
vi.mock('@/lib/kaspiNotifications', () => ({ drainCollected: () => [] }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0, useDbQuery: () => null }));

const r = await import('./repo');
const { DEFAULT_CATEGORIES } = await import('./defaultCategories');
const a = await import('./analytics');

for (const f of readdirSync('drizzle').filter((name) => name.endsWith('.sql')).sort()) {
  for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) sqlite.exec(stmt);
}
const rootId = (offset: number) => (sqlite.prepare(`SELECT id FROM categories WHERE kind = 'expense' AND parent_id IS NULL ORDER BY id LIMIT 1 OFFSET ${offset}`).get() as { id: number }).id;
const catA = rootId(0);
const catB = rootId(1);
const line = (amount: number, day = '10', store: string | null = null, tags: string[] = []) => ({ kind: 'expense' as const, amount, categoryId: catA, note: null, store, counterparty: null, tags, occurredAt: `2026-05-${day}T12:00:00` });
const group = { occurredAt: '2026-05-10T12:00:00', note: null, addTags: [], removeTags: [], places: [], newLines: [] };
const P = { kind: 'month' as const, start: '2026-05-01', end: '2026-06-01' };
const count = () => (sqlite.prepare('SELECT count(*) n FROM transactions').get() as { n: number }).n;
const tagsOf = (id: number) => r.operationsTags([id]);
/** An operation of several items, as an import may bring one (a manual entry is one item): `amount` moves to a second item. */
const withSecondItem = (id: number, categoryId: number, amount: number) => {
  const first = r.getItems(id)[0];
  sqlite.prepare('UPDATE items SET sum = sum - ?, price = price - ? WHERE id = ?').run(amount, amount, first.id);
  sqlite.prepare('INSERT INTO items (transaction_id, position, name, price, sum, category_id, tags) VALUES (?, 1, ?, ?, ?, ?, ?)').run(id, '', amount, amount, categoryId, first.tags ? JSON.stringify(first.tags) : null);
  return id;
};

beforeEach(() => {
  sqlite.exec('DELETE FROM items; DELETE FROM transactions; DELETE FROM merchants;');
});

describe('group', () => {
  it('counts through its operations, the list shows one row with their categories', () => {
    const first = r.saveManual(line(1000));
    const id = r.saveGroup({ ...group, title: ' Trip ', places: ['A'], existingIds: [first], newLines: [line(500, '11', 'A')] });
    expect(count()).toBe(3);
    expect(r.getTransaction(id)).toMatchObject({ total: 1500, source: 'group', title: 'Trip', places: ['A'] });
    expect(r.getTransaction(first)!.parentId).toBe(id);
    expect(a.periodTotal(P, 'expense')).toBe(1500);
    expect(a.listMonthTransactions('2026-05').map((x) => x.id)).toEqual([id]);
    const sums = a.listMonthItemSums('2026-05');
    expect(sums.every((x) => x.transactionId === id)).toBe(true);
    expect(sums).toHaveLength(2);
  });

  it('editing an operation changes the total; moved to another month it leaves, and one left is no group', () => {
    const first = r.saveManual(line(1000));
    const second = r.saveManual(line(2000));
    const id = r.saveGroup({ ...group, title: 'T', existingIds: [first, second] });
    r.saveManual(line(3000), second);
    expect(r.getTransaction(id)!.total).toBe(4000);
    r.saveManual({ ...line(3000), occurredAt: '2026-06-01T12:00:00' }, second);
    expect(r.getTransaction(id)).toBeUndefined();
    expect(r.getTransaction(first)!.parentId).toBeNull();
    expect(r.getTransaction(second)!.parentId).toBeNull();
  });

  it('deleting an operation dissolves it, undo brings everything back', () => {
    const first = r.saveManual(line(1000));
    const second = r.saveManual(line(2000));
    const id = r.saveGroup({ ...group, title: 'T', existingIds: [first, second] });
    const undo = r.deleteTransaction(second);
    expect(r.getTransaction(id)).toBeUndefined();
    expect(r.getTransaction(first)!.parentId).toBeNull();
    expect(a.periodTotal(P, 'expense')).toBe(1000);
    undo();
    expect(r.getTransaction(id)!.total).toBe(3000);
    expect(r.getTransaction(first)!.parentId).toBe(id);
    expect(r.getTransaction(second)!.parentId).toBe(id);
    expect(r.getItems(second)).toHaveLength(1);
    expect(a.periodTotal(P, 'expense')).toBe(3000);
  });

  it('deleting it: the operations go back to the list, or go too', () => {
    const first = r.saveManual(line(1000));
    const second = r.saveManual(line(2000));
    r.deleteGroup(r.saveGroup({ ...group, title: 'T', existingIds: [first, second] }), false);
    expect(count()).toBe(2);
    expect(r.getTransaction(first)!.parentId).toBeNull();
    r.deleteGroup(r.saveGroup({ ...group, title: 'T', existingIds: [first, second] }), true);
    expect(count()).toBe(0);
  });

  it('editing a saved one: an operation taken out returns to the list', () => {
    const [x, y, z] = [r.saveManual(line(1000)), r.saveManual(line(2000)), r.saveManual(line(4000))];
    const id = r.saveGroup({ ...group, title: 'T', existingIds: [x, y, z] });
    r.saveGroup({ ...group, id, title: 'T2', note: 'n', occurredAt: '2026-05-12T12:00:00', existingIds: [x, y] });
    expect(r.getTransaction(id)).toMatchObject({ total: 3000, title: 'T2', note: 'n' });
    expect(r.getTransaction(z)!.parentId).toBeNull();
    expect(r.groupCandidates('2026-05', []).map((c) => c.id)).toEqual([z]);
  });

  it('an operation taken from another group does not leave that one empty', () => {
    const [x, y, z] = [r.saveManual(line(1000)), r.saveManual(line(2000)), r.saveManual(line(4000))];
    const old = r.saveGroup({ ...group, title: 'Old', existingIds: [x, y] });
    r.saveGroup({ ...group, title: 'New', existingIds: [x, z] });
    expect(r.getTransaction(old)).toBeUndefined();
    expect(r.getTransaction(y)!.parentId).toBeNull();
  });
});

describe('deleting items and categories', () => {
  it('keeps totals right and history readable', () => {
    const own = (name: string) => r.createCategory({ kind: 'expense', parentId: null, name, icon: '', color: null, fixed: false });
    const [first, second] = [own('Первая'), own('Вторая')];
    const id = withSecondItem(r.saveManual({ ...line(5000), categoryId: first }), second, 2000);
    const undo = r.deleteItem(r.getItems(id)[1].id);
    expect(r.getTransaction(id)!.total).toBe(3000);
    undo();
    expect(r.getTransaction(id)!.total).toBe(5000);
    r.deleteCategory(second, true);
    expect(r.getTransaction(id)!.total).toBe(3000);
    expect(r.getItems(id)).toHaveLength(1);
    r.deleteCategory(first, false);
    expect(sqlite.prepare('SELECT deleted FROM categories WHERE id = ?').get(first)).toEqual({ deleted: 1 });
    expect(r.getItems(id)[0].categoryId).toBe(first);
  });
});

describe('tags live on items', () => {
  it('a tag on one item counts only its sum, on the whole receipt all of it', () => {
    const q = Number(sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name) VALUES ('expense', 'qr', 'ok', 20000, '2026-05-05T10:00:00', 'Magnum')").run().lastInsertRowid);
    const put = (name: string, sum: number) => Number(sqlite.prepare('INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (?, ?, ?, ?, ?)').run(q, name, sum, sum, catB).lastInsertRowid);
    const wine = put('вино', 5000);
    put('хлеб', 15000);
    r.setItemTags(wine, ['вечеринка']);
    expect(a.tagSums(P, 'expense')).toEqual([{ tag: 'вечеринка', sum: 5000, times: 1 }]);
    expect(a.taggedItems('вечеринка', 'expense')[0]).toMatchObject({ sum: 5000, itemCount: 2, storeName: 'Magnum' });
    r.retagOperation(q, ['поездка'], []);
    expect(a.tagSums(P, 'expense')).toEqual([{ tag: 'поездка', sum: 20000, times: 1 }, { tag: 'вечеринка', sum: 5000, times: 1 }]);
    r.retagOperation(q, [], ['поездка']);
    expect(tagsOf(q)).toEqual(['вечеринка']);
  });

  it('an operation of several items: they carry the tags, undo brings them back, one operation counts once', () => {
    const id = withSecondItem(r.saveManual(line(1000, '10', 'Кафе', ['кофе'])), catB, 400);
    expect(a.taggedItems('кофе', 'expense').reduce((sum, x) => sum + x.sum, 0)).toBe(1000);
    expect(r.tagUses().map((u) => u.categoryId).sort()).toEqual([catA, catB].sort());
    expect(r.tagCounts()).toEqual([{ value: 'кофе', count: 1 }]);
    const undo = r.deleteTransaction(id);
    expect(a.taggedItems('кофе', 'expense')).toHaveLength(0);
    undo();
    expect(a.taggedItems('кофе', 'expense')).toHaveLength(2);
  });

  it('renaming into an existing tag merges them, deleting takes it off everywhere', () => {
    const id = r.saveManual(line(100, '10', null, ['а', 'б']));
    r.saveManual(line(200, '11', null, ['б']));
    r.renameTag('а', 'б');
    expect(tagsOf(id)).toEqual(['б']);
    expect(r.tagCounts()).toEqual([{ value: 'б', count: 2 }]);
    r.deleteTag('б');
    expect(r.tagCounts()).toEqual([]);
  });
});

describe('tags of a group', () => {
  it('saving puts them on all its operations, new ones too, and takes removed ones off', () => {
    const first = r.saveManual(line(100, '10', null, ['старый']));
    const second = r.saveManual(line(200));
    const id = r.saveGroup({ ...group, title: 'T', addTags: ['все'], removeTags: ['старый'], existingIds: [first, second], newLines: [line(50, '11', null, ['своя'])] });
    expect(a.tagSums(P, 'expense').find((x) => x.tag === 'все')).toEqual({ tag: 'все', sum: 350, times: 3 });
    expect(tagsOf(first)).toEqual(['все']);
    expect(r.operationsTags(r.groupChildren(id)).sort()).toEqual(['все', 'своя']);
    expect(a.listMonthItemSums('2026-05').flatMap((x) => x.tags ?? [])).toContain('все');
  });

  it('shows at once on the operations and comes off when not saved', () => {
    const first = r.saveManual(line(100, '10', null, ['старый']));
    const second = r.saveManual(line(200));
    const snapshot: Parameters<typeof r.applyGroupTags>[0] = new Map();
    r.applyGroupTags(snapshot, [first, second], ['все'], []);
    expect(tagsOf(first)).toEqual(['старый', 'все']);
    expect(tagsOf(second)).toEqual(['все']);
    // a tag taken off the form again is gone from them
    r.applyGroupTags(snapshot, [first, second], [], ['старый']);
    expect(tagsOf(first)).toEqual([]);
    expect(tagsOf(second)).toEqual([]);
    // an operation taken out of the group goes back to what it had
    r.applyGroupTags(snapshot, [second], ['все'], ['старый']);
    expect(tagsOf(first)).toEqual(['старый']);
    expect(tagsOf(second)).toEqual(['все']);
    // not saved
    r.applyGroupTags(snapshot, [], [], []);
    expect(tagsOf(first)).toEqual(['старый']);
    expect(tagsOf(second)).toEqual([]);
  });
});

describe('places', () => {
  const receipt = (name: string) => sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name, store_bin) VALUES ('expense', 'qr', 'ok', 700, '2026-05-12T10:00:00', ?, '123')").run(name);

  it('a store from a receipt is locked, a typed place is not', () => {
    r.saveManual(line(100, '10', 'Кафе'));
    r.saveManual(line(100, '10', 'Такси'));
    receipt('Кафе');
    expect(r.placeCounts().find((p) => p.value === 'Кафе')).toEqual({ value: 'Кафе', count: 2, locked: true });
    expect(r.placeCounts().find((p) => p.value === 'Такси')?.locked).toBe(false);
  });

  it('renaming holds for future receipts and for groups', () => {
    const first = r.saveManual(line(100, '10', 'Кафе'));
    const second = r.saveManual(line(100, '10', 'Такси'));
    const id = r.saveGroup({ ...group, title: 'T', places: ['Кафе', 'Такси', 'Своё'], existingIds: [first, second] });
    receipt('Кафе');
    r.renamePlace('Кафе', 'Coffee');
    expect(sqlite.prepare("SELECT name FROM merchants WHERE bin = '123'").get()).toEqual({ name: 'Coffee' });
    expect(r.getTransaction(id)!.places).toEqual(['Coffee', 'Такси', 'Своё']);
    expect(r.getTransaction(first)!.storeName).toBe('Coffee');
  });

  it('deleting clears manual entries and groups, a receipt keeps what it says', () => {
    const first = r.saveManual(line(100, '10', 'Кафе'));
    const second = r.saveManual(line(100, '10', 'Такси'));
    const id = r.saveGroup({ ...group, title: 'T', places: ['Кафе', 'Такси'], existingIds: [first, second] });
    receipt('Кафе');
    r.deletePlace('Кафе');
    expect(r.getTransaction(first)!.storeName).toBeNull();
    expect(r.getTransaction(id)!.places).toEqual(['Такси']);
    expect(r.placeCounts().find((p) => p.value === 'Кафе')).toEqual({ value: 'Кафе', count: 1, locked: true });
  });

  it('deleting clears imported entries too', () => {
    sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name) VALUES ('expense', 'csv', 'ok', 100, '2026-05-12T10:00:00', 'Из файла')").run();
    r.deletePlace('Из файла');
    expect(r.placeCounts().some((p) => p.value === 'Из файла')).toBe(false);
  });
});

describe('stats blocks', () => {
  it('the biggest operations leave a group itself out, places cover manual entries', () => {
    const first = r.saveManual(line(2000, '10', 'Новое'));
    const second = r.saveManual(line(900));
    r.saveGroup({ ...group, title: 'T', existingIds: [first, second] });
    expect(a.biggestOperations(P, 'expense').map((x) => x.total)).toEqual([2000, 900]);
    expect(a.placeSums(P, undefined, 'expense').map((p) => [p.name, p.sum])).toEqual([['Новое', 2000]]);
  });

  it('a place is one whatever brought it: a receipt, a push, a manual entry; money given back is no visit', () => {
    const typed = r.saveManual(line(500, '10', 'Small'));
    sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name, store_bin) VALUES ('expense', 'qr', 'ok', 700, '2026-05-12T10:00:00', 'Small', '123')").run();
    const receipt = (sqlite.prepare('SELECT max(id) id FROM transactions').get() as { id: number }).id;
    sqlite.prepare("INSERT INTO items (transaction_id, name, price, sum) VALUES (?, 'Хлеб', 700, 700)").run(receipt);
    sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name, refund_of) VALUES ('expense', 'kaspi', 'ok', -100, '2026-05-13T10:00:00', 'Small', ?)").run(typed);
    const refund = (sqlite.prepare('SELECT max(id) id FROM transactions').get() as { id: number }).id;
    sqlite.prepare("INSERT INTO items (transaction_id, name, price, sum) VALUES (?, '', -100, -100)").run(refund);
    expect(a.placeSums(P, undefined, 'expense')).toEqual([{ name: 'Small', sum: 1100, times: 2 }]);
  });
});

describe('slices: a place, a product', () => {
  const receipt = (store: string, day: string, lines: [string, string | null, number][]) => {
    const id = Number(sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name) VALUES ('expense', 'qr', 'ok', 0, ?, ?)").run(`2026-05-${day}T10:00:00`, store).lastInsertRowid);
    for (const [raw, ntin, sum] of lines) sqlite.prepare('INSERT INTO items (transaction_id, name, name_raw, ntin, price, sum, category_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, raw, raw, ntin, sum, sum, catB);
    return id;
  };

  it('a place: every item bought there, whatever brought it', () => {
    receipt('Small', '05', [['Молоко', '460001', 500], ['Хлеб', null, 200]]);
    r.saveManual(line(300, '10', 'Small'));
    receipt('Magnum', '06', [['Молоко', '460001', 520]]);
    const rows = a.sliceItems({ by: 'place', value: 'Small' }, 'expense');
    expect(rows.reduce((sum, x) => sum + x.sum, 0)).toBe(1000);
    expect(new Set(rows.map((x) => x.transactionId)).size).toBe(2);
  });

  it('a product: by NTIN across stores, without one by the raw line; the key is the one «Чаще всего покупаешь» gives', () => {
    receipt('Small', '05', [['Молоко', '460001', 500], ['Хлеб', null, 200]]);
    receipt('Magnum', '06', [['Молоко 2.5%', '460001', 520], ['Хлеб', null, 210]]);
    const top = a.topProducts(P);
    const milk = top.find((x) => x.name.startsWith('Молоко'))!;
    expect(milk.key).toBe('460001');
    expect(a.sliceItems({ by: 'product', value: milk.key }, 'expense').map((x) => [x.storeName, x.sum])).toEqual([['Magnum', 520], ['Small', 500]]);
    expect(a.productPurchases('460001')).toBe(2);
    const bread = top.find((x) => x.name === 'Хлеб')!;
    expect(bread.key).toBe(a.productKey({ ntin: null, nameRaw: 'Хлеб', name: 'Хлеб' }));
    expect(a.productPurchases(bread.key)).toBe(2);
  });
});

describe('places in suggestions', () => {
  const names = () => r.storeUses().map((u) => u.name);

  it('come from receipts, manual entries and groups alike', () => {
    const first = r.saveManual(line(100, '10', 'Вручную'));
    const second = r.saveManual(line(100, '10'));
    r.saveGroup({ ...group, title: 'T', places: ['Из группы'], existingIds: [first, second] });
    const q = sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name, store_bin) VALUES ('expense', 'qr', 'ok', 700, '2026-05-12T10:00:00', 'Чек', '123')").run();
    expect(names()).toEqual(expect.arrayContaining(['Вручную', 'Из группы', 'Чек']));
    sqlite.prepare('INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (?, ?, 700, 700, ?)').run(q.lastInsertRowid, 'x', catB);
    r.renameMerchant('123', 'Переименованный');
    expect(names()).toContain('Переименованный');
    expect(names()).not.toContain('Чек');
  });
});

describe('keeping only some tags', () => {
  it('takes the others off every operation, the operations stay', () => {
    const id = r.saveManual(line(100, '10', null, ['дом', 'свой']));
    const other = r.saveManual(line(200, '11', null, ['свой']));
    r.keepOnlyTags(['дом']);
    expect(tagsOf(id)).toEqual(['дом']);
    expect(tagsOf(other)).toEqual([]);
    expect(count()).toBe(2);
  });
});

describe('default tags', () => {
  it('are offered once: one the user deleted does not come back', async () => {
    const { ensureDefaultTags } = await import('@/lib/defaultTags');
    const { getSettings, resetSettings, updateSettings } = await import('@/lib/settings');
    resetSettings();
    ensureDefaultTags();
    const offered = getSettings().savedTags;
    expect(offered.length).toBeGreaterThan(0);
    updateSettings({ savedTags: [] });
    ensureDefaultTags();
    expect(getSettings().savedTags).toEqual([]);
    resetSettings();
    ensureDefaultTags();
    expect(getSettings().savedTags).toEqual(offered);
  });

  it('after a reset come in the language of the settings, not the one still on screen', async () => {
    const { ensureDefaultTags } = await import('@/lib/defaultTags');
    const { getSettings, resetSettings, updateSettings } = await import('@/lib/settings');
    // the interface is still in English (the mock's language), the reset settings say "system" → Russian
    resetSettings();
    ensureDefaultTags();
    expect(getSettings().savedTags).toEqual(['ru:tags.defaults']);
    updateSettings({ lang: 'en', defaultTagsAdded: false, savedTags: [] });
    ensureDefaultTags();
    expect(getSettings().savedTags).toEqual(['en:tags.defaults']);
  });
});

// these change the categories themselves, so they run last
describe('all categories at once', () => {
  const live = () => (sqlite.prepare('SELECT count(*) n FROM categories WHERE deleted = 0').get() as { n: number }).n;
  const fresh = () => DEFAULT_CATEGORIES.length;
  const idOf = (key: string) => (sqlite.prepare('SELECT id FROM categories WHERE key = ?').get(key) as { id: number } | undefined)?.id;

  it('deleting them keeps operations under their old names, or deletes them too', () => {
    r.resetCategories();
    const kept = r.saveManual({ ...line(100), categoryId: idOf('food')! });
    expect(r.operationsInCategories()).toBe(1);
    r.deleteAllCategories(false);
    expect(live()).toBe(0);
    expect(r.getItems(kept)[0].categoryId).toBe(idOf('food'));
    expect(r.getTransaction(kept)!.total).toBe(100);
    r.resetCategories();
    r.deleteAllCategories(true);
    expect(r.getTransaction(kept)).toBeUndefined();
    expect(live()).toBe(0);
    r.resetCategories();
    expect(live()).toBe(fresh());
  });

  it('resetting brings back what was renamed, archived, deleted, and removes the user\'s own', () => {
    r.resetCategories();
    const food = idOf('food')!;
    sqlite.prepare("UPDATE categories SET name = 'Жратва', renamed = 1, icon = 'x', archived = 1 WHERE id = ?").run(food);
    r.deleteCategory(idOf('other')!);
    const own = (name: string, parentId: number | null = null) => r.createCategory({ kind: 'expense', parentId, name, icon: '', color: null, fixed: false });
    own('Пустая');
    const usedRoot = own('Занятая');
    const usedSub = own('Занятая подкатегория', usedRoot);
    own('Пустая подкатегория', food);
    const op = r.saveManual({ ...line(100), categoryId: usedSub });
    r.resetCategories();
    expect(sqlite.prepare('SELECT name, renamed, archived, deleted FROM categories WHERE id = ?').get(food)).toEqual({ name: 'Food', renamed: 0, archived: 0, deleted: 0 });
    expect(idOf('other')).toBeDefined();
    expect(sqlite.prepare("SELECT count(*) n FROM categories WHERE name IN ('Пустая', 'Пустая подкатегория')").get()).toEqual({ n: 0 });
    expect(sqlite.prepare('SELECT deleted FROM categories WHERE id = ?').get(usedSub)).toEqual({ deleted: 1 });
    expect(sqlite.prepare('SELECT deleted FROM categories WHERE id = ?').get(usedRoot)).toEqual({ deleted: 1 });
    expect(r.getItems(op)[0].categoryId).toBe(usedSub);
    expect(live()).toBe(fresh());
  });
});

describe('a receipt of an OFD the app cannot ask', () => {
  // earlier tests reset the categories: one that exists now
  const fresh = (amount: number, day = '10') => ({ ...line(amount, day), categoryId: rootId(0) });
  const link = 'https://check.some-ofd.kz/t?i=777&f=600700000001&s=5624.00&t=20260510T120000';
  // the version that learned the OFD: here the stored link is simply moved to a known one
  const learned = (id: number) =>
    sqlite.prepare("UPDATE transactions SET qr_url = 'http://consumer.oofd.kz?i=777&f=600700000001&s=5624.00&t=20260510T120000' WHERE id = ?").run(id);
  const ofdItems = async (id: number) => {
    const { parseReceipt } = await import('@/lib/ofd');
    const small = (await import('@/lib/__fixtures__/oofd-small.json')).default;
    r.saveParsedReceipt(r.getTransaction(id)!, parseReceipt(JSON.parse(JSON.stringify(small)), { kkmId: '600700000001', fiscalId: '777' }), JSON.parse(JSON.stringify(small)));
    // entered by hand: OFD's receipt waits for the user's word (wave 15), here «Заменить на чек»
    expect(r.getTransaction(id)).toMatchObject({ source: 'manual', arrival: 'ask' });
    r.replaceWithArrived(id);
  };

  it('is kept with its amount and time; entered by hand it still knows its OFD, and its items replace the manual entry once asked', async () => {
    const saved = r.saveReceiptFromQr(link);
    expect(saved).toMatchObject({ status: 'new', unsupported: true });
    expect(r.getTransaction(saved.id)).toMatchObject({ status: 'error', total: 562400, lastError: 'unsupportedHost|check.some-ofd.kz' });
    expect(r.saveReceiptFromQr(link).status).toBe('duplicate');

    r.saveManual(fresh(562400), saved.id);
    expect(r.getTransaction(saved.id)).toMatchObject({ source: 'manual', status: 'ok', lastError: 'unsupportedHost|check.some-ofd.kz' });
    expect(r.requeueNowSupported()).toEqual([]);

    learned(saved.id);
    expect(r.requeueNowSupported()).toEqual([saved.id]);
    expect(r.getTransaction(saved.id)).toMatchObject({ source: 'manual', status: 'ok', lastError: null });
    await ofdItems(saved.id);
    expect(r.getTransaction(saved.id)).toMatchObject({ source: 'qr', status: 'ok' });
    expect(count()).toBe(1);
  });

  it('not entered by hand goes back to waiting once its OFD is known', () => {
    const { id } = r.saveReceiptFromQr(link);
    learned(id);
    expect(r.requeueNowSupported()).toEqual([id]);
    expect(r.getTransaction(id)).toMatchObject({ status: 'pending', lastError: null });
  });

  it('entered by hand into a group: when its items come, the group total follows the receipt', async () => {
    const { id } = r.saveReceiptFromQr(link);
    r.saveManual(fresh(5000), id);
    const other = r.saveManual(fresh(1000));
    const groupId = r.saveGroup({ ...group, title: 'T', existingIds: [id, other] });
    expect(r.getTransaction(groupId)!.total).toBe(6000);
    learned(id);
    await ofdItems(id);
    // the Small receipt of the fixture: 5 624 ₸, dated 2026-10-30, so it leaves a May group and the group dissolves
    expect(r.getTransaction(groupId)).toBeUndefined();
    expect(r.getTransaction(id)!.parentId).toBeNull();
  });
});

describe('an item of a receipt', () => {
  const receipt = async (fiscalId: string) => {
    const { parseReceipt } = await import('@/lib/ofd');
    const small = (await import('@/lib/__fixtures__/oofd-small.json')).default;
    const { id } = r.saveReceiptFromQr(`http://consumer.oofd.kz?i=${fiscalId}&f=600700000001&s=5624.00&t=20260510T120000`);
    r.saveParsedReceipt(r.getTransaction(id)!, parseReceipt(JSON.parse(JSON.stringify(small)), { kkmId: '600700000001', fiscalId }), {});
    return id;
  };
  const first = (id: number) => r.getItems(id).find((it) => r.canRemember(it))!;

  it('a category only in this receipt is remembered nowhere; for the product, the other receipt follows', async () => {
    sqlite.exec('DELETE FROM category_rules;');
    // earlier tests reset the categories: ones that exist now
    const [catA, catB] = [rootId(0), rootId(1)];
    const [one, two] = [await receipt('801'), await receipt('802')];
    const before = first(two).categoryId;
    r.setItemCategory(first(one).id, catB, false);
    expect(first(one)).toMatchObject({ categoryId: catB, categorySource: 'user' });
    expect(first(two).categoryId).toBe(before);
    expect(sqlite.prepare('SELECT count(*) n FROM category_rules').get()).toEqual({ n: 0 });

    r.setItemCategory(first(one).id, catA);
    expect(first(two).categoryId).toBe(catA);
  });

  it('a new price moves the total by the difference, the unit price follows', async () => {
    const id = await receipt('803');
    const item = first(id);
    const total = r.getTransaction(id)!.total;
    r.setItemSum(item.id, item.sum + 10000);
    expect(r.getTransaction(id)!.total).toBe(total + 10000);
    const now = r.getItems(id).find((it) => it.id === item.id)!;
    expect(now.sum).toBe(item.sum + 10000);
    expect(now.price).toBe(Math.round(now.sum / now.quantity));
  });
});

describe('what counts in the totals (R6)', () => {
  const receipt = (total: number, status: string, lastError: string | null, fiscal: string) =>
    sqlite
      .prepare("INSERT INTO transactions (kind, source, status, occurred_at, total, last_error, kkm_id, fiscal_id) VALUES ('expense', 'qr', ?, '2026-05-12T12:00:00', ?, ?, 'K', ?)")
      .run(status, total, lastError, fiscal);

  it('a receipt of an unknown OFD and an unreadable one count, as one «waiting» slice; others do not', () => {
    const manual = sqlite.prepare("INSERT INTO transactions (kind, source, occurred_at, total) VALUES ('expense', 'manual', '2026-05-12T12:00:00', 1000) RETURNING id").get() as { id: number };
    sqlite.prepare("INSERT INTO items (transaction_id, name, price, sum) VALUES (?, 'x', 1000, 1000)").run(manual.id);
    receipt(5300, 'error', 'unsupportedHost|check.example-ofd.kz', '1');
    receipt(700, 'error', 'badFormat|TypeError', '2');
    receipt(200, 'pending', null, '3');
    receipt(9999, 'error', 'notReceipt', '4');
    expect(a.periodTotal(P, 'expense')).toBe(1000 + 5300 + 700 + 200);
    expect(a.pendingTotal(P, 'expense')).toBe(5300 + 700 + 200);
    // the slices add up to the total: categories (items) + the waiting slice
    const categories = a.categorySums(P, 'expense').reduce((s, c) => s + c.sum, 0);
    expect(categories + a.pendingTotal(P, 'expense')).toBe(a.periodTotal(P, 'expense'));
  });
});
