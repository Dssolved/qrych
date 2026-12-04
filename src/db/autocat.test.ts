/// <reference types="node" />
// Category rules of receipt items on a real SQLite (TS1): which guess wins, what remembering reaches,
// and that a type rule can be changed again (R4, R5 of the 2026-11-10 audit).
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: () => null, setItemSync: () => {} } }));
vi.mock('@/i18n', () => ({ default: { t: (k: string) => k }, i18n: { t: (k: string) => k }, useLocale: () => 'ru' }));
vi.mock('@/lib/kaspiNotifications', () => ({ drainCollected: () => [] }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0, useDbQuery: () => null }));

const r = await import('./repo');

const catId = (key: string) => (sqlite.prepare('SELECT id FROM categories WHERE key = ?').get(key) as { id: number }).id;
const SWEETS = catId('food.sweets');
const A = catId('cafe');
const B = catId('household');
const C = catId('health');

const GUM = '4870000000011';
const OTHER_GUM = '4870000000028';
const STORE = '111111111111';
const OTHER_STORE = '222222222222';

let fiscal = 0;
/** A receipt with one gum item (a catalog card says it is gum); its category is guessed as on a real scan. */
function receipt(bin: string = OTHER_STORE, ntin = GUM): number {
  fiscal++;
  const tx = sqlite
    .prepare(
      "INSERT INTO transactions (kind, source, status, occurred_at, total, store_bin, kkm_id, fiscal_id) VALUES ('expense', 'qr', 'ok', '2026-11-01T12:00:00', 300, ?, 'K', ?) RETURNING id",
    )
    .get(bin, String(fiscal)) as { id: number };
  const item = sqlite
    .prepare("INSERT INTO items (transaction_id, name, name_raw, ntin, price, sum) VALUES (?, 'Orbit', ?, ?, 300, 300) RETURNING id")
    .get(tx.id, ntin === GUM ? 'Жев.рез. Orbit' : 'Жев.рез. Dirol', ntin) as { id: number };
  r.reguessProducts([ntin]);
  return item.id;
}
const item = (id: number) => sqlite.prepare('SELECT category_id c, category_source s, type FROM items WHERE id = ?').get(id) as { c: number | null; s: string | null; type: string | null };
const setSource = (id: number, source: string, categoryId: number) =>
  sqlite.prepare('UPDATE items SET category_source = ?, category_id = ? WHERE id = ?').run(source, categoryId, id);

beforeEach(() => {
  sqlite.exec('DELETE FROM items; DELETE FROM transactions; DELETE FROM category_rules; DELETE FROM products; UPDATE categories SET archived = 0, deleted = 0;');
  for (const ntin of [GUM, OTHER_GUM]) sqlite.prepare("INSERT INTO products (ntin, type, status, checked_at) VALUES (?, 'gum', 'found', '2026-11-01T12:00:00')").run(ntin);
});

describe('which guess wins', () => {
  it('a gum card puts the item into sweets, by the catalog', () => {
    expect(item(receipt())).toEqual({ c: SWEETS, s: 'catalog', type: 'gum' });
  });

  it('product rule > store rule > type rule > the type itself', () => {
    const inStore = receipt(STORE);
    r.setTypeCategory('gum', A);
    expect(item(inStore)).toMatchObject({ c: A, s: 'rule' });
    r.setStoreCategory(STORE, B);
    expect(item(inStore)).toMatchObject({ c: B, s: 'store' });
    // remembered for the product from another receipt: stronger than the store
    r.setItemCategory(receipt(), C);
    expect(item(inStore)).toMatchObject({ c: C, s: 'rule' });
  });

  it('a store rule taken back returns its receipts to the guessing', () => {
    const inStore = receipt(STORE);
    r.setStoreCategory(STORE, B);
    r.clearStoreCategory(STORE);
    expect(item(inStore)).toMatchObject({ c: SWEETS, s: 'catalog' });
  });
});

describe('remembering for the product (learn)', () => {
  it('reaches the same product guessed by the catalog (R4)', () => {
    const other = receipt();
    r.setItemCategory(receipt(), A);
    expect(item(other)).toMatchObject({ c: A, s: 'rule' });
  });

  it('reaches every guessed source and leaves what was picked by hand, for the receipt or imported', () => {
    const guessed = ['dict', 'catalog', 'store', 'rule'].map((s) => {
      const id = receipt();
      setSource(id, s, SWEETS);
      return id;
    });
    const kept = ['user', 'receipt', 'import'].map((s) => {
      const id = receipt();
      setSource(id, s, B);
      return id;
    });
    r.setItemCategory(receipt(), A);
    for (const id of guessed) expect(item(id)).toMatchObject({ c: A, s: 'rule' });
    for (const id of kept) expect(item(id).c).toBe(B);
  });
});

describe('a rule for the type', () => {
  it('can be changed again: items it moved move once more (R5)', () => {
    const items = [receipt(), receipt()];
    r.setTypeCategory('gum', A);
    r.setTypeCategory('gum', B);
    for (const id of items) expect(item(id)).toMatchObject({ c: B, s: 'rule' });
  });

  it('a product remembered by hand stays where it is', () => {
    const remembered = receipt();
    r.setItemCategory(remembered, C);
    const other = receipt();
    r.setTypeCategory('gum', A);
    expect(item(remembered).c).toBe(C);
    expect(item(other).c).toBe(C);
  });

  it('a type changed by hand takes items the old type rule moved', () => {
    const id = receipt();
    r.setTypeCategory('gum', A);
    r.setItemType(id, 'juice');
    expect(item(id)).toMatchObject({ type: 'juice', c: catId('food.drinks'), s: 'catalog' });
  });

  it('an archived category is not guessed any more', () => {
    const id = receipt();
    r.setTypeCategory('gum', A);
    sqlite.prepare('UPDATE categories SET archived = 1 WHERE id = ?').run(A);
    r.reguessProducts([GUM]);
    expect(item(id)).toMatchObject({ c: SWEETS, s: 'catalog' });
  });

  it('a deleted category keeps its items: that is their history', () => {
    const id = receipt();
    r.setTypeCategory('gum', A);
    sqlite.prepare('UPDATE categories SET deleted = 1 WHERE id = ?').run(A);
    r.reguessProducts([GUM]);
    expect(item(id).c).toBe(A);
  });

  it('«перенесём N» counts exactly what the rule then moves', () => {
    const picked = receipt();
    // stay: another gum remembered by hand (a product rule), and gum from a store with its own rule
    const remembered = receipt(OTHER_STORE, OTHER_GUM);
    r.setItemCategory(remembered, C);
    const inStore = receipt(STORE);
    r.setStoreCategory(STORE, B);
    const all = [picked, remembered, inStore, receipt(), receipt()];
    const before = all.map((id) => item(id).c);
    const promised = r.countTypeMoves('gum', A, picked);
    r.setTypeCategory('gum', A);
    const moved = all.filter((id, i) => id !== picked && item(id).c !== before[i]).length;
    expect(moved).toBe(2);
    expect(promised).toBe(moved);
  });
});

describe('«Попадает сюда само» on a category screen (wave 10)', () => {
  const gumIn = (id: number) => r.categoryTypes(id).find((x) => x.type === 'gum');

  it('a type is listed where it goes now: by the template, then by a rule', () => {
    receipt();
    receipt();
    expect(gumIn(SWEETS)).toMatchObject({ byRule: false, template: SWEETS, purchases: 2 });
    r.setTypeCategory('gum', A);
    expect(gumIn(SWEETS)).toBeUndefined();
    expect(gumIn(A)).toMatchObject({ byRule: true, template: SWEETS, purchases: 2 });
  });

  it('a lost address is the section, then «Другое» (rule 2)', () => {
    sqlite.prepare('UPDATE categories SET archived = 1 WHERE id = ?').run(SWEETS);
    expect(gumIn(catId('food'))).toMatchObject({ byRule: false });
    sqlite.prepare('UPDATE categories SET archived = 1 WHERE id = ?').run(catId('food'));
    expect(gumIn(catId('other'))).toMatchObject({ byRule: false });
  });

  it('«Убрать» sends guessed items back, counted before; hand-placed ones stay', () => {
    const guessed = [receipt(), receipt()];
    const remembered = receipt(OTHER_STORE, OTHER_GUM);
    r.setItemCategory(remembered, C);
    r.setTypeCategory('gum', A);
    const promised = r.countTypeClearMoves('gum');
    r.clearTypeCategory('gum');
    for (const id of guessed) expect(item(id)).toMatchObject({ c: SWEETS, s: 'catalog' });
    expect(item(remembered).c).toBe(C);
    expect(promised).toBe(guessed.length);
    expect(gumIn(A)).toBeUndefined();
  });
});

describe('deleting a category with «Перенести покупки в…» (wave 10)', () => {
  const own = () => r.createCategory({ kind: 'expense', parentId: catId('food'), name: 'Жвачка', icon: '🫧' });
  const exists = (id: number) => !!sqlite.prepare('SELECT 1 FROM categories WHERE id = ?').get(id);

  it('says where its types go once it is gone (rule 2)', () => {
    const gum = own();
    r.setTypeCategory('gum', gum);
    expect(r.typesLeaving([gum])).toEqual([{ type: 'gum', to: SWEETS }]);
    expect(r.typesLeaving([SWEETS]).find((x) => x.type === 'chocolate')?.to).toBe(catId('food'));
  });

  it('moves the purchases, what was learned and its types; new purchases follow', () => {
    const gum = own();
    const guessed = receipt();
    const remembered = receipt(OTHER_STORE, OTHER_GUM);
    r.setItemCategory(remembered, gum);
    r.setTypeCategory('gum', gum);
    const inStore = receipt(STORE);
    r.setStoreCategory(STORE, gum);
    r.moveAndDeleteCategory(gum, A);
    for (const id of [guessed, remembered, inStore]) expect(item(id).c).toBe(A);
    expect(exists(gum)).toBe(false);
    // the next ones: by the product rule, the type rule and the store rule — all now point at A
    expect(item(receipt(OTHER_STORE, OTHER_GUM)).c).toBe(A);
    expect(item(receipt()).c).toBe(A);
    expect(item(receipt(STORE)).c).toBe(A);
  });

  it('types that went there by the template follow too', () => {
    const id = receipt();
    expect(item(id).c).toBe(SWEETS);
    const sweets = r.createCategory({ kind: 'expense', parentId: catId('food'), name: 'Сладости', icon: '🍬' });
    // a stand-in for a built-in subcategory: the template's address of gum is itself here
    sqlite.prepare("UPDATE categories SET key = NULL WHERE id = ?").run(SWEETS);
    sqlite.prepare("UPDATE categories SET key = 'food.sweets' WHERE id = ?").run(sweets);
    sqlite.prepare('UPDATE items SET category_id = ? WHERE id = ?').run(sweets, id);
    r.moveAndDeleteCategory(sweets, A);
    expect(item(id).c).toBe(A);
    expect(r.typeCategoryId('gum')).toBe(A);
    sqlite.prepare("UPDATE categories SET key = 'food.sweets' WHERE id = ?").run(SWEETS);
  });
});

describe('a subcategory moved to another section (wave 10)', () => {
  it('keeps its purchases and types; once gone, its types fall to the section it stands in now', () => {
    const id = receipt();
    r.moveSubcategory(SWEETS, A);
    try {
      expect(item(id).c).toBe(SWEETS);
      expect(r.typeCategoryId('gum')).toBe(SWEETS);
      sqlite.prepare('UPDATE categories SET archived = 1 WHERE id = ?').run(SWEETS);
      expect(r.typeCategoryId('gum')).toBe(A);
      r.reguessProducts([GUM]);
      expect(item(id).c).toBe(A);
    } finally {
      sqlite.prepare('UPDATE categories SET parent_id = ? WHERE id = ?').run(catId('food'), SWEETS);
    }
  });

  it('only a subcategory, only under a section of the same kind', () => {
    const before = (sqlite.prepare('SELECT parent_id p FROM categories WHERE id = ?').get(SWEETS) as { p: number }).p;
    r.moveSubcategory(SWEETS, catId('food.tea'));
    r.moveSubcategory(SWEETS, catId('income.salary'));
    r.moveSubcategory(A, B);
    expect((sqlite.prepare('SELECT parent_id p FROM categories WHERE id = ?').get(SWEETS) as { p: number }).p).toBe(before);
    expect((sqlite.prepare('SELECT parent_id p FROM categories WHERE id = ?').get(A) as { p: number | null }).p).toBeNull();
  });
});

describe('an add-on line of a café («-Без сиропа»)', () => {
  /** A receipt of a coffee and its add-on, guessed as on a real scan; ids of both lines. */
  function coffee(): [number, number] {
    fiscal++;
    const tx = sqlite
      .prepare(
        "INSERT INTO transactions (kind, source, status, occurred_at, total, store_bin, kkm_id, fiscal_id) VALUES ('expense', 'qr', 'ok', '2026-11-01T12:00:00', 900, ?, 'K', ?) RETURNING id",
      )
      .get(STORE, String(fiscal)) as { id: number };
    const line = (position: number, name: string) =>
      (sqlite.prepare('INSERT INTO items (transaction_id, position, name, name_raw, price, sum) VALUES (?, ?, ?, ?, 450, 450) RETURNING id').get(tx.id, position, name, name) as { id: number }).id;
    const ids: [number, number] = [line(0, 'Флэт уайт 0,2'), line(1, '-Без сиропа')];
    r.splitReceiptByItems(tx.id);
    return ids;
  }

  it('goes where the line above it went, and follows it when that line is moved', () => {
    const [drink, addOn] = coffee();
    expect(item(drink)).toMatchObject({ c: catId('cafe.coffee'), type: 'coffee_drink' });
    expect(item(addOn)).toMatchObject({ c: catId('cafe.coffee'), s: 'dict', type: null });
    r.setItemCategory(drink, A, false);
    expect(item(addOn)).toMatchObject({ c: A, s: 'rule' });
  });
});

describe('«похожие из истории»', () => {
  /** A receipt of one unknown line, guessed as on a real scan. */
  function line(name: string): number {
    fiscal++;
    const tx = sqlite
      .prepare(
        "INSERT INTO transactions (kind, source, status, occurred_at, total, store_bin, kkm_id, fiscal_id) VALUES ('expense', 'qr', 'ok', '2026-11-01T12:00:00', 900, ?, 'K', ?) RETURNING id",
      )
      .get(STORE, String(fiscal)) as { id: number };
    const id = (sqlite.prepare('INSERT INTO items (transaction_id, name, name_raw, price, sum) VALUES (?, ?, ?, 900, 900) RETURNING id').get(tx.id, name, name) as { id: number }).id;
    r.splitReceiptByItems(tx.id);
    return id;
  }

  it('a product taught for good teaches its longer names; «только в этом чеке» teaches nothing', () => {
    r.setItemCategory(line('Том ям'), A);
    expect(item(line('Том ям с креветками'))).toMatchObject({ c: A, s: 'similar' });
    r.setItemCategory(line('Бенедикт'), C, false);
    expect(item(line('Бенедикт с лососем'))).toMatchObject({ c: catId('food.fish'), s: 'dict' });
  });

  it('an older unknown line moves when a similar product is taught later', () => {
    const older = line('Боул Демо 350 г');
    expect(item(older).c).toBeNull();
    r.setItemCategory(line('Боул Демо'), A);
    expect(item(older)).toMatchObject({ c: A, s: 'similar' });
  });
});
