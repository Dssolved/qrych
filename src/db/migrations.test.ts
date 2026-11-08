/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort();

/** Applies migrations numbered from..to, e.g. 0..5 */
function migrate(db: DatabaseSync, from: number, to: number) {
  for (const f of files) {
    const n = Number(f.slice(0, 4));
    if (n < from || n > to) continue;
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  }
}

const id = (db: DatabaseSync, key: string) => (db.prepare('SELECT id FROM categories WHERE key = ?').get(key) as { id: number }).id;

describe('category set v2 migration', () => {
  it('moves the real data onto the new set', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db, 0, 5);

    // Artyom's own subcategories, a renamed built-in and a custom one under a removed section
    db.prepare("INSERT INTO categories (parent_id, kind, name, icon, sort_order) VALUES (?, 'expense', 'Специи', '🧂', 14)").run(id(db, 'food'));
    db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Аренда квартиры', '🔑')").run(id(db, 'utilities'));
    db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Кроссовки', '👟')").run(id(db, 'clothes'));
    db.prepare("UPDATE categories SET name = 'Кафе', renamed = 1 WHERE key = 'cafe'").run();
    const custom = (name: string) => (db.prepare('SELECT id FROM categories WHERE name = ?').get(name) as { id: number }).id;

    db.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-11-02T10:00:00', 0)");
    const item = db.prepare('INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (1, ?, 1, 1, ?)');
    const booked: Record<string, number> = {
      spices: custom('Специи'),
      rent: custom('Аренда квартиры'),
      utilities: id(db, 'utilities'),
      small: id(db, 'small'),
      big: id(db, 'big'),
      sport: id(db, 'sport'),
      haircut: id(db, 'haircut'),
      hospital: id(db, 'health.hospital'),
      foodOther: id(db, 'food.other'),
      clouds: id(db, 'subs.clouds'),
      clothes: id(db, 'clothes'),
      books: id(db, 'books'),
    };
    for (const [name, cat] of Object.entries(booked)) item.run(name, cat);
    db.prepare("INSERT INTO category_rules (key, category_id) VALUES ('name:гриф', ?)").run(id(db, 'sport'));

    migrate(db, 6, 6);

    const categoryOf = (name: string) => {
      const row = db.prepare('SELECT c.key FROM items i JOIN categories c ON c.id = i.category_id WHERE i.name = ?').get(name);
      return (row as { key: string | null }).key;
    };
    expect(categoryOf('spices')).toBe('food.spices');
    expect(categoryOf('rent')).toBe('housing.rent');
    expect(categoryOf('utilities')).toBe('housing.utilities');
    expect(categoryOf('small')).toBe('things');
    expect(categoryOf('big')).toBe('things');
    expect(categoryOf('sport')).toBe('things.gear');
    expect(categoryOf('haircut')).toBe('health');
    expect(categoryOf('hospital')).toBe('health.doctors');
    expect(categoryOf('foodOther')).toBe('food');
    expect(categoryOf('clouds')).toBe('subs.claude');
    expect(categoryOf('clothes')).toBe('things.clothes');
    expect(categoryOf('books')).toBe('fun.books');

    // nothing lost, nothing duplicated
    expect((db.prepare('SELECT count(*) n FROM items WHERE category_id IS NULL').get() as { n: number }).n).toBe(0);
    expect(db.prepare("SELECT count(*) n FROM categories WHERE key = 'food.spices'").get()).toEqual({ n: 1 });
    expect(db.prepare("SELECT count(*) n FROM categories WHERE name IN ('Специи', 'Аренда квартиры') AND key IS NULL").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT c.key FROM category_rules r JOIN categories c ON c.id = r.category_id").get()).toEqual({ key: 'things.gear' });
    // a custom subcategory of a section that became a subcategory moves up to the new section
    expect(db.prepare('SELECT p.key FROM categories c JOIN categories p ON p.id = c.parent_id WHERE c.name = ?').get('Кроссовки')).toEqual({ key: 'things' });

    const roots = db.prepare("SELECT key FROM categories WHERE kind = 'expense' AND parent_id IS NULL ORDER BY sort_order").all().map((r) => r.key);
    expect(roots).toEqual(['food', 'cafe', 'housing', 'subs', 'household', 'transport', 'health', 'things', 'fun', 'gifts', 'other']);
    const subs = (key: string) =>
      db.prepare('SELECT key FROM categories WHERE parent_id = ? AND key IS NOT NULL ORDER BY sort_order').all(id(db, key)).map((r) => r.key);
    expect(subs('things')).toEqual(['things.clothes', 'things.shoes', 'things.electronics', 'things.gear', 'things.misc']);
    expect(subs('housing')).toEqual(['housing.rent', 'housing.utilities', 'housing.internet']);
    expect(subs('food')).toHaveLength(16);
    expect(db.prepare("SELECT renamed FROM categories WHERE key = 'cafe'").get()).toEqual({ renamed: 0 });
  });

  it('recognizes the own rent and spices by their names', () => {
    for (const [spices, rent] of [['специи', 'Apartment rental'], ['Приправы', 'аренда']]) {
      const db = new DatabaseSync(':memory:');
      migrate(db, 0, 5);
      db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', ?, '')").run(id(db, 'food'), spices);
      db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', ?, '')").run(id(db, 'utilities'), rent);
      migrate(db, 6, 6);
      expect(db.prepare('SELECT count(*) n FROM categories WHERE key IS NULL').get()).toEqual({ n: 0 });
      expect(db.prepare("SELECT count(*) n FROM categories WHERE key IN ('food.spices', 'housing.rent')").get()).toEqual({ n: 2 });
    }
  });

  it('works on a fresh install', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 0, 6);
    expect(db.prepare("SELECT count(*) n FROM categories WHERE kind = 'expense' AND parent_id IS NULL").get()).toEqual({ n: 11 });
    expect(db.prepare("SELECT count(*) n FROM categories WHERE kind = 'expense' AND parent_id IS NOT NULL").get()).toEqual({ n: 44 });
  });
});

describe('fixed spending migration', () => {
  it('marks Housing and Subscriptions as fixed, nothing else', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 0, 8);
    db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Своя', '')").run(id(db, 'housing'));
    migrate(db, 9, 10);
    const fixed = db.prepare('SELECT key, name FROM categories WHERE fixed = 1 ORDER BY key').all();
    expect(fixed).toEqual([
      { key: 'housing', name: 'Housing' },
      { key: 'subs', name: 'Subscriptions' },
    ]);
    // subcategories inherit it in the app, the column stays off on them
    expect(db.prepare("SELECT fixed FROM categories WHERE name = 'Своя'").get()).toEqual({ fixed: 0 });
  });
});

describe('tags on items migration', () => {
  it('moves tags down to items, a group\'s to its operations, and drops the column', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 0, 12);
    const add = (sql: string) => Number(db.prepare(sql).run().lastInsertRowid);
    const receipt = add(`INSERT INTO transactions (kind, source, status, total, occurred_at, tags) VALUES ('expense', 'qr', 'ok', 300, '2026-09-01T10:00:00', '["старый"]')`);
    const group = add(`INSERT INTO transactions (kind, source, status, total, occurred_at, tags, title) VALUES ('expense', 'group', 'ok', 200, '2026-09-02T10:00:00', '["поездка"]', 'С')`);
    const tagged = add(`INSERT INTO transactions (kind, source, status, total, occurred_at, tags, parent_id) VALUES ('expense', 'manual', 'ok', 100, '2026-09-02T10:00:00', '["свой","поездка"]', ${group})`);
    const plain = add(`INSERT INTO transactions (kind, source, status, total, occurred_at, parent_id) VALUES ('expense', 'manual', 'ok', 100, '2026-09-02T10:00:00', ${group})`);
    const none = add(`INSERT INTO transactions (kind, source, status, total, occurred_at) VALUES ('expense', 'manual', 'ok', 50, '2026-09-03T10:00:00')`);
    const item = (tx: number, name: string) => db.prepare('INSERT INTO items (transaction_id, name, price, sum) VALUES (?, ?, 1, 1)').run(tx, name);
    item(receipt, 'r1');
    item(receipt, 'r2');
    item(tagged, 'tagged');
    item(plain, 'plain');
    item(none, 'none');

    migrate(db, 13, 13);

    const tagsOf = (name: string) => (db.prepare('SELECT tags FROM items WHERE name = ?').get(name) as { tags: string | null }).tags;
    expect(tagsOf('r1')).toBe('["старый"]');
    expect(tagsOf('r2')).toBe('["старый"]');
    expect(JSON.parse(tagsOf('tagged')!).sort()).toEqual(['поездка', 'свой']);
    expect(tagsOf('plain')).toBe('["поездка"]');
    expect(tagsOf('none')).toBeNull();
    expect(db.prepare("SELECT count(*) n FROM pragma_table_info('transactions') WHERE name = 'tags'").get()).toEqual({ n: 0 });
  });
});

describe('group source migration', () => {
  it('calls the old splits groups and touches nothing else', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 0, 14);
    db.exec(`INSERT INTO transactions (kind, source, status, total, occurred_at, title) VALUES ('expense', 'split', 'ok', 300, '2026-09-01T10:00:00', 'Поездка')`);
    db.exec(`INSERT INTO transactions (kind, source, status, total, occurred_at) VALUES ('expense', 'manual', 'ok', 100, '2026-09-01T10:00:00')`);
    migrate(db, 15, 15);
    expect(db.prepare('SELECT source FROM transactions ORDER BY id').all()).toEqual([{ source: 'group' }, { source: 'manual' }]);
  });
});

describe('products migration', () => {
  it('adds the catalog cache and a type on items, keeping items as they were', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, 0, 15);
    db.exec("INSERT INTO transactions (id, kind, source, status, total, occurred_at) VALUES (1, 'expense', 'qr', 'ok', 100, '2026-11-01T10:00:00')");
    db.exec("INSERT INTO items (transaction_id, name, price, sum, ntin) VALUES (1, 'Молоко', 100, 100, '0200000000001')");
    migrate(db, 16, 16);
    expect(db.prepare('SELECT name, ntin, type FROM items').get()).toEqual({ name: 'Молоко', ntin: '0200000000001', type: null });
    db.exec("INSERT INTO products (ntin, status, checked_at) VALUES ('0200000000001', 'found', '2026-11-08T12:00:00')");
    expect(db.prepare('SELECT attempts FROM products').get()).toEqual({ attempts: 0 });
  });
});
