/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { type Backup, CURRENT_SCHEMA, DATA_MIGRATIONS, dumpDatabase, parseBackup, restoreBackup, type Sql } from './backup';

const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort();
const migrationSql: Record<number, string> = Object.fromEntries(files.map((f) => [Number(f.slice(0, 4)), readFileSync(`drizzle/${f}`, 'utf8')]));

function migrate(db: DatabaseSync, from: number, to: number) {
  for (let n = from; n <= to; n++) {
    for (const stmt of migrationSql[n].split('--> statement-breakpoint')) if (stmt.trim()) db.exec(stmt);
  }
}

function fresh(to = CURRENT_SCHEMA) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db, 0, to);
  return db;
}

const sqlOf = (db: DatabaseSync): Sql => ({
  exec: (s) => db.exec(s),
  run: (s, params) => void db.prepare(s).run(...(params as never[])),
  all: (s, params = []) => db.prepare(s).all(...(params as never[])) as Record<string, unknown>[],
});

const id = (db: DatabaseSync, key: string) => (db.prepare('SELECT id FROM categories WHERE key = ?').get(key) as { id: number }).id;

/** Some real-looking data: a receipt with items, a manual entry, a rule, a merchant, a notification. */
function fill(db: DatabaseSync) {
  db.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Специи', '🧂')").run(id(db, 'food'));
  const spices = (db.prepare("SELECT id FROM categories WHERE name = 'Специи'").get() as { id: number }).id;
  db.exec(
    "INSERT INTO transactions (id, kind, source, status, occurred_at, total, store_name, kkm_id, fiscal_id) VALUES (10, 'expense', 'qr', 'ok', '2026-11-02T10:00:00', 150000, 'Magnum', 'k', 'f1')",
  );
  db.exec("INSERT INTO transactions (id, kind, source, occurred_at, total, note) VALUES (11, 'expense', 'manual', '2026-11-03T09:00:00', 70000, 'обед')");
  const item = db.prepare('INSERT INTO items (transaction_id, position, name, price, sum, category_id, category_source) VALUES (?, ?, ?, ?, ?, ?, ?)');
  item.run(10, 0, 'Соль', 20000, 20000, spices, 'user');
  item.run(10, 1, 'Хлеб', 130000, 130000, null, null);
  item.run(11, 0, '', 70000, 70000, spices, 'user');
  db.prepare("INSERT INTO category_rules (key, category_id) VALUES ('name:соль', ?)").run(spices);
  db.exec("INSERT INTO merchants (bin, name) VALUES ('123', 'Магнум')");
}

const tables = (db: DatabaseSync) => {
  const out: Record<string, unknown[]> = {};
  for (const t of ['categories', 'transactions', 'items', 'category_rules', 'merchants', 'bank_notifications']) {
    out[t] = db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all();
  }
  return out;
};

describe('backup restore', () => {
  it('a backup of the current schema comes back 1:1', () => {
    const a = fresh();
    fill(a);
    const backup = dumpDatabase(sqlOf(a), '2026-11-03T12:00:00');
    expect(backup.schema).toBe(CURRENT_SCHEMA);

    const b = fresh();
    b.exec("INSERT INTO transactions (kind, source, occurred_at, total) VALUES ('expense', 'manual', '2026-01-01T00:00:00', 1)");
    const parsed = parseBackup(JSON.stringify(backup));
    if (!('backup' in parsed)) throw new Error('not parsed');
    expect(parsed.summary).toMatchObject({ transactions: 2, items: 3, exportedAt: '2026-11-03T12:00:00' });
    restoreBackup(sqlOf(b), parsed.backup, migrationSql);

    expect(tables(b)).toEqual(tables(a));
  });

  it('a backup from before category set v2 ends up as the migration would leave it', () => {
    const old = fresh(5);
    // the own "Специи" and "Аренда", as the real data was
    old.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Специи', '🧂')").run(id(old, 'food'));
    old.prepare("INSERT INTO categories (parent_id, kind, name, icon) VALUES (?, 'expense', 'Аренда', '🔑')").run(id(old, 'utilities'));
    old.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-10-30T10:00:00', 150000)");
    const rent = (old.prepare("SELECT id FROM categories WHERE name = 'Аренда'").get() as { id: number }).id;
    old.prepare("INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (1, '', 150000, 150000, ?)").run(rent);
    old.prepare("INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (1, 'спорт', 1, 1, ?)").run(id(old, 'sport'));

    // the old app wrote no `schema`
    const { schema: _, ...backup } = dumpDatabase(sqlOf(old), '2026-10-31T10:00:00');
    const expected = old;
    migrate(expected, 6, CURRENT_SCHEMA);

    const target = fresh();
    const parsed = parseBackup(JSON.stringify(backup));
    if (!('backup' in parsed)) throw new Error('not parsed');
    expect(parsed.summary.schema).toBe(5);
    restoreBackup(sqlOf(target), parsed.backup, migrationSql);

    expect(tables(target)).toEqual(tables(expected));
    const keyOf = (name: string) =>
      (target.prepare('SELECT c.key FROM items i JOIN categories c ON c.id = i.category_id WHERE i.name = ?').get(name) as { key: string }).key;
    expect(keyOf('')).toBe('housing.rent');
    expect(keyOf('спорт')).toBe('things.gear');
  });

  it('a backup from before fixed spending gets Housing and Subscriptions as fixed', () => {
    const old = fresh(8);
    fill(old);
    const backup = dumpDatabase(sqlOf(old), '2026-11-02T10:00:00');
    backup.schema = 8;
    // the old app had no such field at all
    for (const row of backup.categories) delete row.fixed;

    const target = fresh();
    target.exec("UPDATE categories SET fixed = 1 WHERE key = 'food'");
    restoreBackup(sqlOf(target), backup, migrationSql);

    const fixed = target.prepare('SELECT key FROM categories WHERE fixed = 1 ORDER BY key').all().map((r) => r.key);
    expect(fixed).toEqual(['housing', 'subs']);
    expect((target.prepare('SELECT count(*) n FROM items').get() as { n: number }).n).toBe(3);
  });

  it('a current backup keeps what the user marked as fixed', () => {
    const a = fresh();
    a.exec("UPDATE categories SET fixed = CASE key WHEN 'food' THEN 1 ELSE 0 END WHERE parent_id IS NULL");
    const backup = dumpDatabase(sqlOf(a), '2026-11-03T12:00:00');
    const b = fresh();
    restoreBackup(sqlOf(b), backup, migrationSql);
    expect(b.prepare('SELECT key FROM categories WHERE fixed = 1').all().map((r) => r.key)).toEqual(['food']);
  });

  it('a foreign or broken file is refused', () => {
    expect(parseBackup('not json')).toEqual({ error: 'notBackup' });
    expect(parseBackup(JSON.stringify({ app: 'other' }))).toEqual({ error: 'notBackup' });
    expect(parseBackup(JSON.stringify({ app: 'qrych', categories: [], transactions: 'x' }))).toEqual({ error: 'broken' });
    expect(parseBackup(JSON.stringify({ app: 'qrych', schema: CURRENT_SCHEMA + 1, categories: [], transactions: [], items: [], categoryRules: [], merchants: [] }))).toEqual({
      error: 'newer',
    });
  });

  it('a backup that fails to load leaves the data as it was', () => {
    const db = fresh();
    fill(db);
    const before = tables(db);
    const backup: Backup = { ...dumpDatabase(sqlOf(db), 'x') };
    // an item pointing at a transaction that is not there
    backup.items = [...backup.items, { ...backup.items[0], id: 999, transactionId: 12345 }];
    expect(() => restoreBackup(sqlOf(db), backup, migrationSql)).toThrow();
    expect(tables(db)).toEqual(before);
  });
});

// TS3 / R18 of the 2026-11-10 audit: a new migration that changes data has to be replayed over older backups,
// or they restore unconverted, silently. Every migration with UPDATE / INSERT / DELETE is either in
// DATA_MIGRATIONS or here with the reason it is not.
const NOT_REPLAYED: Record<number, string> = {
  1: 'seeds the built-in categories: a backup brings its own categories',
  13: 'moves tags from operations to items; a backup of schema 12 restores without tags (none are known to exist)',
};

describe('data migrations', () => {
  it('every migration that changes data is replayed over old backups or says why not', () => {
    const changing = Object.entries(migrationSql)
      .filter(([, text]) => /^\s*(UPDATE|INSERT|DELETE)\b/im.test(text.replace(/--> statement-breakpoint/g, '\n')))
      .map(([n]) => Number(n));
    const missing = changing.filter((n) => !DATA_MIGRATIONS.includes(n) && !(n in NOT_REPLAYED));
    expect(missing, 'add to DATA_MIGRATIONS in backup.ts, or to NOT_REPLAYED here with the reason').toEqual([]);
  });
});
