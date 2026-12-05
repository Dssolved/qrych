/// <reference types="node" />
// Accounts in the data (wave 11, step 1, docs/ACCOUNTS.md): the migration, transfers out of the stats,
// what a deleted account leaves, backups and CSV with accounts and without them.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { operationsToCsv, parseOperationsCsv } from '@/lib/csvOperations';
import type { Period } from '@/lib/period';

import { type Backup, CURRENT_SCHEMA, dumpDatabase, parseBackup, restoreBackup, type Sql } from './backup';
import { existingSignatures, readCsvExport, writeCsvImport } from './csvWrite';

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

const analytics = await import('./analytics');

const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort();
const migrationSql: Record<number, string> = Object.fromEntries(files.map((f) => [Number(f.slice(0, 4)), readFileSync(`drizzle/${f}`, 'utf8')]));
const migrate = (target: DatabaseSync, from: number, to: number) => {
  for (let n = from; n <= to; n++) for (const stmt of migrationSql[n].split('--> statement-breakpoint')) if (stmt.trim()) target.exec(stmt);
};
const fresh = (to = CURRENT_SCHEMA) => {
  const d = new DatabaseSync(':memory:');
  d.exec('PRAGMA foreign_keys = ON');
  migrate(d, 0, to);
  return d;
};
const sqlOf = (d: DatabaseSync): Sql => ({
  exec: (s) => d.exec(s),
  run: (s, params) => void d.prepare(s).run(...(params as never[])),
  all: (s, params = []) => d.prepare(s).all(...(params as never[])) as Record<string, unknown>[],
});
const one = <T,>(d: DatabaseSync, q: string) => d.prepare(q).get() as T;
const catId = (d: DatabaseSync, key: string) => one<{ id: number }>(d, `SELECT id FROM categories WHERE key = '${key}'`).id;

/** Two accounts, a purchase from the deposit, a salary onto it and a transfer from it to cash. */
function fill(d: DatabaseSync) {
  d.exec(`INSERT INTO accounts (id, name, icon, type, main, opening_balance, opened_at, rate, kaspi_number) VALUES
    (1, 'Kaspi Депозит', '🏦', 'deposit', 1, 50000000, '2026-12-01T09:00:00', 1410, 'D-003'),
    (2, 'Наличные', '💵', 'cash', 0, 500000, '2026-12-01T09:00:00', NULL, NULL)`);
  d.exec(`INSERT INTO transactions (id, kind, source, occurred_at, total, account_id) VALUES
    (1, 'expense', 'manual', '2026-12-02T10:00:00', 150000, 1),
    (2, 'income', 'manual', '2026-12-03T10:00:00', 30000000, 1)`);
  d.exec(`INSERT INTO transactions (id, kind, source, occurred_at, total, account_id, to_account_id) VALUES
    (3, 'transfer', 'manual', '2026-12-04T10:00:00', 1000000, 1, 2)`);
  d.prepare("INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (1, '', 150000, 150000, ?)").run(catId(d, 'food'));
  d.prepare("INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (2, '', 30000000, 30000000, ?)").run(catId(d, 'income.salary'));
}

describe('accounts in the data', () => {
  it('the migration leaves every operation as it was, with no account', () => {
    const old = fresh(20);
    old.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-11-02T10:00:00', 70000)");
    migrate(old, 21, CURRENT_SCHEMA);
    expect(one(old, 'SELECT total, account_id, to_account_id FROM transactions')).toEqual({ total: 70000, account_id: null, to_account_id: null });
    expect(one<{ n: number }>(old, 'SELECT count(*) n FROM accounts').n).toBe(0);
  });

  it('one main account at most', () => {
    const d = fresh();
    fill(d);
    expect(() => d.exec("INSERT INTO accounts (name, type, main, opened_at) VALUES ('Gold', 'card', 1, '2026-12-01T09:00:00')")).toThrow();
    d.exec("INSERT INTO accounts (name, type, opened_at) VALUES ('Gold', 'card', '2026-12-01T09:00:00')");
  });

  it('a deleted account leaves its operations without an account, a transfer «не из счетов» on that side', () => {
    const d = fresh();
    fill(d);
    d.exec('DELETE FROM accounts WHERE id = 1');
    expect(d.prepare('SELECT id, account_id, to_account_id FROM transactions ORDER BY id').all()).toEqual([
      { id: 1, account_id: null, to_account_id: null },
      { id: 2, account_id: null, to_account_id: null },
      { id: 3, account_id: null, to_account_id: 2 },
    ]);
  });
});

describe('a transfer is neither spent nor earned', () => {
  beforeEach(() => {
    for (const t of ['items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    fill(sqlite);
  });
  const december = { start: '2026-12-01T00:00:00', end: '2027-01-01T00:00:00' } as Period;

  it('the period totals and the largest operations do not see it', () => {
    expect(analytics.periodTotal(december, 'expense')).toBe(150000);
    expect(analytics.periodTotal(december, 'income')).toBe(30000000);
    expect(analytics.unitTotals(december.start, december.end, 'expense', 'month').map((r) => r.sum)).toEqual([150000]);
    expect(analytics.biggestOperations(december, 'expense').map((r) => r.id)).toEqual([1]);
  });
});

describe('backup with accounts', () => {
  it('comes back 1:1', () => {
    const a = fresh();
    fill(a);
    const backup = dumpDatabase(sqlOf(a), '2026-12-05T12:00:00');
    expect(backup.accounts).toHaveLength(2);
    const b = fresh();
    restoreBackup(sqlOf(b), backup, migrationSql);
    for (const t of ['accounts', 'transactions']) expect(b.prepare(`SELECT * FROM ${t} ORDER BY id`).all()).toEqual(a.prepare(`SELECT * FROM ${t} ORDER BY id`).all());
  });

  it('a backup from before accounts restores without them, and a restore takes away the accounts there were', () => {
    const old = fresh(20);
    old.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-11-02T10:00:00', 70000)");
    // what the old app wrote: no accounts key, no account fields
    const { accounts: _, ...written } = dumpDatabase(sqlOf(old), '2026-11-03T12:00:00');
    for (const row of written.transactions) {
      delete row.accountId;
      delete row.toAccountId;
    }
    written.schema = 20;
    const parsed = parseBackup(JSON.stringify(written));
    if (!('backup' in parsed)) throw new Error('not parsed');

    const target = fresh();
    fill(target);
    restoreBackup(sqlOf(target), parsed.backup as Backup, migrationSql);
    expect(target.prepare('SELECT id, total, account_id FROM transactions').all()).toEqual([{ id: 1, total: 70000, account_id: null }]);
    expect(one<{ n: number }>(target, 'SELECT count(*) n FROM accounts').n).toBe(0);
  });
});

describe('CSV with accounts', () => {
  const names = (d: DatabaseSync) => (id: number | null) => ({
    category: id == null ? '' : String(one<{ name: string }>(d, `SELECT name FROM categories WHERE id = ${id}`).name),
    subcategory: '',
  });
  const csvCategories = (d: DatabaseSync) =>
    (d.prepare('SELECT id, key, kind, parent_id, deleted, name FROM categories').all() as { id: number; key: string | null; kind: 'expense' | 'income'; parent_id: number | null; deleted: number; name: string }[]).map(
      (c) => ({ id: c.id, key: c.key, kind: c.kind, parentId: c.parent_id, deleted: !!c.deleted, names: [c.name] }),
    );

  it('no «Счёт» column for someone without accounts', () => {
    const d = fresh();
    d.exec("INSERT INTO transactions (id, kind, source, occurred_at, total) VALUES (1, 'expense', 'manual', '2026-11-02T10:00:00', 70000)");
    d.prepare("INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (1, '', 70000, 70000, ?)").run(catId(d, 'food'));
    expect(operationsToCsv(readCsvExport(sqlOf(d), names(d)), 'ru').split('\n')[0]).not.toContain('Счёт');
  });

  it('the account goes out by name and comes back to the account of that name; a transfer is not a row', () => {
    const a = fresh();
    fill(a);
    const rows = readCsvExport(sqlOf(a), names(a));
    expect(rows.map((r) => [r.kind, r.account])).toEqual([
      ['expense', 'Kaspi Депозит'],
      ['income', 'Kaspi Депозит'],
    ]);
    const text = operationsToCsv(rows, 'ru');
    expect(text.replace(/^﻿/, '').split('\n')[0]).toMatch(/^Дата;Тип;Сумма;Счёт;Категория/);

    const b = fresh();
    b.exec("INSERT INTO accounts (id, name, type, opened_at) VALUES (7, 'kaspi депозит', 'deposit', '2026-12-01T09:00:00')");
    const parsed = parseOperationsCsv(text, csvCategories(b), existingSignatures(sqlOf(b)), [{ id: 7, name: 'kaspi депозит' }]);
    if ('error' in parsed) throw new Error(parsed.error);
    expect(parsed.operations.map((op) => op.accountId)).toEqual([7, 7]);
    writeCsvImport(sqlOf(b), parsed.operations);
    expect(b.prepare('SELECT account_id FROM transactions').all()).toEqual([{ account_id: 7 }, { account_id: 7 }]);
  });

  it('an account the app does not have is left out', () => {
    const d = fresh();
    const parsed = parseOperationsCsv('Дата;Сумма;Счёт\n2026-12-01;100;Халык', csvCategories(d), new Map(), []);
    if ('error' in parsed) throw new Error(parsed.error);
    expect(parsed.operations[0].accountId).toBeNull();
  });
});
