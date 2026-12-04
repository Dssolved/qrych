/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import type { MmTransaction } from '@/lib/mmImport';

import type { Sql } from './backup';
import { countMmImported, deleteMmImport, importedMmIds, writeMmImport } from './mmWrite';

const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort();
function migrate(db: DatabaseSync, upTo = Infinity) {
  for (const f of files) {
    if (Number(f.slice(0, 4)) > upTo) continue;
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) db.exec(stmt);
  }
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}
const sqlOf = (db: DatabaseSync): Sql => ({
  exec: (s) => db.exec(s),
  run: (s, params) => void db.prepare(s).run(...(params as never[])),
  all: (s, params = []) => db.prepare(s).all(...(params as never[])) as Record<string, unknown>[],
});

const tx = (externalId: string, categoryKey: string, kind: 'expense' | 'income' = 'expense'): MmTransaction => ({
  externalId,
  kind,
  occurredAt: '2025-05-01T10:00:00',
  total: 100000,
  note: 'заметка',
  categoryKey,
  type: null,
});

describe('categories for the MM import (migration 0008)', () => {
  it('adds tickets after taxi and «from family» after scholarship', () => {
    const db = fresh();
    const subs = db
      .prepare("SELECT key FROM categories WHERE parent_id = (SELECT id FROM categories WHERE key = 'transport') ORDER BY sort_order")
      .all()
      .map((r) => r.key);
    expect(subs).toEqual(['transport.public', 'transport.taxi', 'transport.tickets']);
    const income = db.prepare("SELECT key FROM categories WHERE kind = 'income' AND parent_id IS NULL ORDER BY sort_order").all().map((r) => r.key);
    // with the income of template v3 (0020) around them
    expect(income).toEqual(['income.salary', 'income.side', 'income.scholarship', 'income.family', 'income.deposit', 'income.cashback', 'income.sale', 'income.other']);
  });

  it('runs twice without duplicates', () => {
    const db = fresh();
    for (const stmt of readFileSync(`drizzle/${files.find((f) => f.startsWith('0008'))}`, 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
    expect(db.prepare("SELECT count(*) n FROM categories WHERE key IN ('transport.tickets', 'income.family')").get()).toEqual({ n: 2 });
    expect(db.prepare("SELECT sort_order FROM categories WHERE key = 'income.other'").get()).toEqual({ sort_order: 7 });
  });
});

describe('writing the MM import', () => {
  it('one item per transaction, category by key, marked as imported', () => {
    const db = fresh();
    expect(writeMmImport(sqlOf(db), [tx('a', 'transport.tickets'), tx('b', 'income.family', 'income')])).toBe(2);
    const rows = db
      .prepare('SELECT t.source, t.external_id, t.note, i.name, i.sum, i.category_source, c.key FROM transactions t JOIN items i ON i.transaction_id = t.id JOIN categories c ON c.id = i.category_id ORDER BY t.id')
      .all();
    expect(rows).toEqual([
      { source: 'mm', external_id: 'a', note: 'заметка', name: '', sum: 100000, category_source: 'import', key: 'transport.tickets' },
      { source: 'mm', external_id: 'b', note: 'заметка', name: '', sum: 100000, category_source: 'import', key: 'income.family' },
    ]);
  });

  it('a second import of the same file adds nothing', () => {
    const db = fresh();
    writeMmImport(sqlOf(db), [tx('a', 'food'), tx('b', 'food')]);
    expect(writeMmImport(sqlOf(db), [tx('a', 'food'), tx('b', 'food'), tx('c', 'food')])).toBe(1);
    expect(countMmImported(sqlOf(db))).toBe(3);
    expect(importedMmIds(sqlOf(db))).toEqual(new Set(['a', 'b', 'c']));
  });

  it('a key this database lacks falls back to Other', () => {
    const db = fresh();
    writeMmImport(sqlOf(db), [tx('a', 'no.such.key')]);
    expect(db.prepare('SELECT c.key FROM items i JOIN categories c ON c.id = i.category_id').get()).toEqual({ key: 'other' });
  });

  it('deleting the import leaves manual entries and receipts alone', () => {
    const db = fresh();
    db.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-11-02T10:00:00', 500)");
    db.exec("INSERT INTO transactions (id, kind, source, occurred_at, total, kkm_id, fiscal_id) VALUES (2, 'expense', 'qr', '2026-11-02T11:00:00', 700, 'k', 'f')");
    db.exec("INSERT INTO items (transaction_id, name, price, sum) VALUES (1, '', 500, 500), (2, 'Хлеб', 700, 700)");
    writeMmImport(sqlOf(db), [tx('a', 'food'), tx('b', 'food')]);
    deleteMmImport(sqlOf(db));
    expect(db.prepare('SELECT id, source FROM transactions ORDER BY id').all()).toEqual([
      { id: 1, source: 'manual' },
      { id: 2, source: 'qr' },
    ]);
    expect(db.prepare('SELECT count(*) n FROM items').get()).toEqual({ n: 2 });
  });
});
