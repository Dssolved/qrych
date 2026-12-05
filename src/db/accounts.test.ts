/// <reference types="node" />
// Accounts in the data (wave 11, step 1, docs/ACCOUNTS.md): the migration, transfers out of the stats,
// what a deleted account leaves, backups and CSV with accounts and without them.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { operationsToCsv, parseOperationsCsv } from '@/lib/csvOperations';
import type { Period } from '@/lib/period';

import { type Backup, CURRENT_SCHEMA, dumpDatabase, parseBackup, restoreBackup, type Sql } from './backup';
import { existingSignatures, readCsvExport, writeCsvImport } from './csvWrite';
import type { ManualInput } from './repo';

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
const acc = await import('./accounts');
const repo = await import('./repo');
const inbox = await import('./inbox');
const rec = await import('./reconcile');
const settings = await import('@/lib/settings');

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

describe('accounts in Settings', () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    for (const t of ['items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 9, 0, 0) });
  });
  const draft = (name: string, type: 'card' | 'cash' | 'deposit' = 'card', openingBalance = 0) =>
    ({ name, icon: '💳', type, openingBalance, rate: null, spendable: true, kaspiNumber: null }) as const;
  const tx = (id: number, kind: string, at: string, total: number, from: number | null, to: number | null = null, extra = '') =>
    sqlite.exec(`INSERT INTO transactions (id, kind, source, occurred_at, total, account_id, to_account_id${extra ? ', status' : ''}) VALUES (${id}, '${kind}', 'manual', '${at}', ${total}, ${from}, ${to}${extra ? `, '${extra}'` : ''})`);
  const mainId = () => acc.listAccounts().find((a) => a.main)?.id;

  it('the balance: the typed number, then what came and went after it', () => {
    const deposit = acc.createAccount(draft('Депозит', 'deposit', 50000000));
    const cash = acc.createAccount(draft('Наличные', 'cash', 500000));
    tx(1, 'expense', '2026-11-30T10:00:00', 999999, deposit); // before: already in the typed number
    tx(2, 'expense', '2026-12-02T10:00:00', 150000, deposit);
    tx(3, 'expense', '2026-12-02T11:00:00', -20000, deposit); // a refund comes back
    tx(4, 'income', '2026-12-03T10:00:00', 30000000, deposit);
    tx(5, 'transfer', '2026-12-04T10:00:00', 1000000, deposit, cash);
    tx(6, 'transfer', '2026-12-04T11:00:00', 200000, null, cash); // from outside the accounts
    tx(7, 'expense', '2026-12-05T10:00:00', 70000, cash, null, 'pending'); // a receipt waiting for OFD counts
    tx(8, 'expense', '2026-12-05T11:00:00', 1, null); // no account: no balance
    const balances = acc.accountBalances();
    expect(balances.get(deposit)).toBe(50000000 - 150000 + 20000 + 30000000 - 1000000);
    expect(balances.get(cash)).toBe(500000 + 1000000 + 200000 - 70000);
    expect(acc.accountOperations(deposit)).toBe(5);
    expect(acc.accountMovements(deposit)).toBe(4);
  });

  it('typing the balance again counts from now', () => {
    const id = acc.createAccount(draft('Gold', 'card', 100000));
    tx(1, 'expense', '2026-12-02T10:00:00', 30000, id);
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    acc.setOpeningBalance(id, 500000);
    expect(acc.accountBalances().get(id)).toBe(500000);
    expect(acc.accountMovements(id)).toBe(0);
  });

  it('the first account is main; main moves; an archived main hands it to the first active', () => {
    const a = acc.createAccount(draft('A'));
    const b = acc.createAccount(draft('B'));
    expect(mainId()).toBe(a);
    acc.setMainAccount(b);
    expect(mainId()).toBe(b);
    acc.setAccountArchived(b, true);
    expect(mainId()).toBe(a);
    acc.setAccountArchived(b, false);
    expect(mainId()).toBe(a);
    acc.setAccountArchived(a, true);
    acc.setAccountArchived(b, true);
    expect(mainId()).toBeUndefined();
    expect(acc.listAccounts().map((x) => x.name)).toEqual(['A', 'B']);
  });

  it('deleting with «move»: operations and transfer sides go over, a transfer onto itself goes away', () => {
    const a = acc.createAccount(draft('A'));
    const b = acc.createAccount(draft('B'));
    const c = acc.createAccount(draft('C'));
    tx(1, 'expense', '2026-12-02T10:00:00', 100, a);
    tx(2, 'transfer', '2026-12-02T11:00:00', 100, a, b);
    tx(3, 'transfer', '2026-12-02T12:00:00', 100, c, a);
    acc.deleteAccount(a, b);
    expect(sqlite.prepare('SELECT id, account_id, to_account_id FROM transactions ORDER BY id').all()).toEqual([
      { id: 1, account_id: b, to_account_id: null },
      { id: 3, account_id: c, to_account_id: b },
    ]);
    expect(mainId()).toBe(b);
  });

  it('deleting with «keep»: operations stay without an account, a transfer with no account left goes away', () => {
    const a = acc.createAccount(draft('A'));
    const b = acc.createAccount(draft('B'));
    tx(1, 'expense', '2026-12-02T10:00:00', 100, a);
    tx(2, 'transfer', '2026-12-02T11:00:00', 100, a, b);
    tx(3, 'transfer', '2026-12-02T12:00:00', 100, a, null);
    acc.deleteAccount(a, null);
    expect(sqlite.prepare('SELECT id, account_id, to_account_id FROM transactions ORDER BY id').all()).toEqual([
      { id: 1, account_id: null, to_account_id: null },
      { id: 2, account_id: null, to_account_id: b },
    ]);
  });

  it('a Kaspi number is kept as Kaspi writes it', () => {
    const id = acc.createAccount({ ...draft('Депозит', 'deposit'), kaspiNumber: ' d-003 ' });
    expect(acc.listAccounts()[0].kaspiNumber).toBe('D-003');
    acc.updateAccount(id, { kaspiNumber: '  ' });
    expect(acc.listAccounts()[0].kaspiNumber).toBeNull();
  });
});

describe('the account of an operation', () => {
  beforeEach(() => {
    for (const t of ['bank_notifications', 'items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
  });
  const make = (name: string, type: 'card' | 'cash' | 'deposit', extra: { spendable?: boolean; kaspiNumber?: string } = {}) =>
    acc.createAccount({ name, icon: '💳', type, openingBalance: 0, rate: null, spendable: extra.spendable ?? true, kaspiNumber: extra.kaspiNumber ?? null });
  const accountOf = (id: number) => (sqlite.prepare('SELECT account_id a FROM transactions WHERE id = ?').get(id) as { a: number | null }).a;
  const food = () => catId(sqlite, 'food');
  const manual = (accountId?: number | null): ManualInput => ({
    kind: 'expense',
    amount: 10000,
    categoryId: food(),
    note: null,
    store: null,
    counterparty: null,
    tags: [],
    occurredAt: '2026-12-05T10:00:00',
    accountId,
  });

  it('without accounts nothing gets one', () => {
    expect(acc.defaultAccountId('expense')).toBeNull();
    const id = repo.saveManual(manual(acc.defaultAccountId('expense')));
    expect(accountOf(id)).toBeNull();
  });

  it('the main one by default; a deposit one can’t spend from is not offered for an expense', () => {
    const locked = make('Несъёмный', 'deposit', { spendable: false });
    const gold = make('Gold', 'card');
    acc.setMainAccount(locked);
    expect(acc.defaultAccountId('income')).toBe(locked);
    expect(acc.defaultAccountId('expense')).toBe(gold);
    expect(acc.pickableAccounts('expense').map((a) => a.id)).toEqual([gold]);
    expect(acc.pickableAccounts('expense', locked).map((a) => a.id)).toEqual([locked, gold]);
  });

  it('a manual entry keeps the account it was given; edited without one, it keeps its own', () => {
    const gold = make('Gold', 'card');
    const cash = make('Наличные', 'cash');
    const id = repo.saveManual(manual(cash));
    expect(accountOf(id)).toBe(cash);
    repo.saveManual(manual(undefined), id);
    expect(accountOf(id)).toBe(cash);
    repo.saveManual(manual(null), id);
    expect(accountOf(id)).toBeNull();
    acc.setTransactionAccount(id, gold);
    expect(accountOf(id)).toBe(gold);
  });

  it('a scanned receipt goes to the main account, and to the cash one when OFD says it was paid in cash', async () => {
    const { parseReceipt } = await import('@/lib/ofd');
    const small = (await import('@/lib/__fixtures__/oofd-small.json')).default;
    const gold = make('Gold', 'card');
    const cash = make('Наличные', 'cash');
    const scan = (fiscal: string) => repo.saveReceiptFromQr(`http://consumer.oofd.kz?i=${fiscal}&f=600700000001&s=5624.00&t=20261205T120000`).id;
    const answer = (paymentType: string) => {
      const json = JSON.parse(JSON.stringify(small));
      json.ticket.payments = [{ paymentType, sum: 5624 }];
      return json;
    };
    const byCard = scan('801');
    expect(accountOf(byCard)).toBe(gold);
    repo.saveParsedReceipt(repo.getTransaction(byCard)!, parseReceipt(answer('CARD'), { kkmId: '600700000001', fiscalId: '801' }), {});
    expect(accountOf(byCard)).toBe(gold);
    const byCash = scan('802');
    repo.saveParsedReceipt(repo.getTransaction(byCash)!, parseReceipt(answer('CASH'), { kkmId: '600700000001', fiscalId: '802' }), {});
    expect(accountOf(byCash)).toBe(cash);
    // picked by hand before OFD answered: left as it is
    const picked = scan('803');
    const deposit = make('Депозит', 'deposit');
    acc.setTransactionAccount(picked, deposit);
    repo.saveParsedReceipt(repo.getTransaction(picked)!, parseReceipt(answer('CASH'), { kkmId: '600700000001', fiscalId: '803' }), {});
    expect(accountOf(picked)).toBe(deposit);
  });

  it('pushes: interest to its deposit by number, the rest to Kaspi Gold’s account; a refund where the purchase was paid from', () => {
    const deposit = make('Депозит', 'deposit', { kaspiNumber: 'D-003' });
    const gold = make('Gold', 'card');
    const cash = make('Наличные', 'cash');
    sqlite.prepare('UPDATE accounts SET kaspi_gold = 1 WHERE id = ?').run(gold);
    let n = 0;
    const push = (title: string, text: string) => {
      n++;
      sqlite.prepare("INSERT INTO bank_notifications (uid, package, posted_at, title, text) VALUES (?, 'kz.kaspi.mobile', '2026-12-05T09:00:00', ?, ?)").run(`a${n}`, title, text);
      return (sqlite.prepare('SELECT max(id) id FROM bank_notifications').get() as { id: number }).id;
    };
    const interest = inbox.recordPush(push('Kaspi Депозит D-003', 'Проценты за ноябрь: \n 7 207,00 ₸\nНа Депозите: 1 ₸'), catId(sqlite, 'income.deposit'))!;
    expect(accountOf(interest)).toBe(deposit);
    const other = inbox.recordPush(push('Kaspi Депозит D-009', 'Проценты за ноябрь: \n 1,00 ₸\nНа Депозите: 1 ₸'), catId(sqlite, 'income.deposit'))!;
    expect(accountOf(other)).toBe(deposit); // no deposit D-009: the main one, the first account
    const bought = inbox.recordPush(push('Kaspi Gold', 'Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸'), food())!;
    expect(accountOf(bought)).toBe(gold);
    acc.setTransactionAccount(bought, cash);
    const back = inbox.refundPush(push('Kaspi Gold', 'Пополнение: 500 ₸\nИван И.'), bought)!;
    expect(accountOf(back)).toBe(cash);
  });
});

describe('the accounts screen', () => {
  beforeEach(() => {
    for (const t of ['items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    fill(sqlite);
  });

  it('a history: every operation with the account, newest first, each with how it moved this account', () => {
    const { txs, sums } = acc.accountHistory(1);
    expect(txs.map((t) => t.id)).toEqual([3, 2, 1]);
    expect(txs.map((t) => acc.accountDelta(t, 1))).toEqual([-1000000, 30000000, -150000]);
    expect(acc.accountDelta(txs[0], 2)).toBe(1000000);
    expect(sums.map((s) => s.transactionId).sort()).toEqual([1, 2]);
    expect(acc.accountHistory(2).txs.map((t) => t.id)).toEqual([3]);
  });

  it('the total is every account together', () => {
    expect(acc.accountsTotal()).toBe(50000000 - 150000 + 30000000 - 1000000 + 500000 + 1000000);
  });
});

describe('a transfer', () => {
  beforeEach(() => {
    for (const t of ['bank_notifications', 'items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 9, 0, 0) });
  });
  afterEach(() => vi.useRealTimers());
  const make = (name: string, openingBalance: number) =>
    acc.createAccount({ name, icon: '🏦', type: 'card', openingBalance, rate: null, spendable: true, kaspiNumber: null });
  const transfer = (from: number | null, to: number | null, amount = 1000000) => ({ from, to, amount, occurredAt: '2026-12-03T10:00:00', note: null });

  it('moves money between accounts and stays out of every total', async () => {
    const deposit = make('Депозит', 50000000);
    const cash = make('Наличные', 0);
    const id = acc.saveTransfer(transfer(deposit, cash));
    expect(acc.accountBalances().get(deposit)).toBe(49000000);
    expect(acc.accountBalances().get(cash)).toBe(1000000);
    const { buildSections } = await import('@/lib/listSections');
    const tx = repo.getTransaction(id)!;
    const built = buildSections([tx], [], { fullName: () => '', icon: () => '', colorKey: () => null }, 'Чек');
    expect([built.expense, built.income]).toEqual([0, 0]);
    expect(analytics.periodTotal({ start: '2026-12-01T00:00:00', end: '2027-01-01T00:00:00' } as Period, 'expense')).toBe(0);
  });

  it('one side may be «не из счетов», not both; not onto itself', () => {
    const gold = make('Gold', 0);
    expect(acc.transferReady(transfer(null, gold))).toBe(true);
    expect(acc.transferReady(transfer(null, null))).toBe(false);
    expect(acc.transferReady(transfer(gold, gold))).toBe(false);
    expect(acc.transferReady(transfer(gold, null, 0))).toBe(false);
    acc.saveTransfer(transfer(null, gold, 500000));
    expect(acc.accountBalances().get(gold)).toBe(500000);
  });

  it('edited in place; told from a push, the push is done and undone with it', () => {
    const gold = make('Gold', 0);
    sqlite.prepare("INSERT INTO bank_notifications (uid, package, posted_at, title, text) VALUES ('t1', 'kz.kaspi.mobile', '2026-12-03T10:00:00', 'Kaspi Gold', 'Пополнение: 10 000 ₸\nс карты другого банка')").run();
    const pushId = (sqlite.prepare('SELECT max(id) id FROM bank_notifications').get() as { id: number }).id;
    const id = acc.saveTransfer(transfer(null, gold), undefined, pushId);
    expect(sqlite.prepare('SELECT state, transaction_id t FROM bank_notifications WHERE id = ?').get(pushId)).toEqual({ state: 'done', t: id });
    expect(repo.getTransaction(id)).toMatchObject({ kind: 'transfer', source: 'kaspi' });
    acc.saveTransfer(transfer(null, gold, 300000), id);
    expect(acc.accountBalances().get(gold)).toBe(300000);
    inbox.undoPush(pushId);
    expect(repo.getTransaction(id)).toBeUndefined();
  });
});

describe('«Поправить остаток»', () => {
  beforeEach(() => {
    for (const t of ['items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    sqlite.exec("DELETE FROM categories WHERE key IN ('unrecorded', 'income.unrecorded')");
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 9, 0, 0) });
  });
  afterEach(() => vi.useRealTimers());
  const make = () => acc.createAccount({ name: 'Gold', icon: '💳', type: 'card', openingBalance: 1000000, rate: null, spendable: true, kaspiNumber: null });
  const at = (h: number) => vi.setSystemTime(new Date(2026, 11, 5, h, 0, 0));

  it('less than the app thought: an expense in «Не записано», seen in the stats; the balance is the real one', () => {
    const id = make();
    at(10);
    const done = acc.adjustBalance(id, 957000)!;
    expect(done.diff).toBe(-43000);
    expect(repo.getTransaction(done.id)).toMatchObject({ kind: 'expense', source: 'adjust', total: 43000, accountId: id });
    expect(acc.accountBalances().get(id)).toBe(957000);
    expect(analytics.periodTotal({ start: '2026-12-01T00:00:00', end: '2027-01-01T00:00:00' } as Period, 'expense')).toBe(43000);
    const category = sqlite.prepare("SELECT kind, archived, parent_id FROM categories WHERE key = 'unrecorded'").get();
    expect(category).toEqual({ kind: 'expense', archived: 1, parent_id: null });
  });

  it('more is income; the same number twice adds nothing; «Не записано» is made once', () => {
    const id = make();
    at(10);
    expect(acc.adjustBalance(id, 1050000)!.diff).toBe(50000);
    at(11);
    expect(acc.adjustBalance(id, 1050000)).toBeNull();
    acc.adjustBalance(id, 1060000);
    expect((sqlite.prepare("SELECT count(*) n FROM categories WHERE key = 'income.unrecorded'").get() as { n: number }).n).toBe(1);
    expect(acc.accountBalances().get(id)).toBe(1060000);
  });

  it('edited as a manual entry, it stays a correction', () => {
    const id = make();
    at(10);
    const done = acc.adjustBalance(id, 990000)!;
    const categoryId = (sqlite.prepare("SELECT id FROM categories WHERE key = 'unrecorded'").get() as { id: number }).id;
    repo.saveManual({ kind: 'expense', amount: 20000, categoryId, note: 'такси', store: null, counterparty: null, tags: [], occurredAt: '2026-12-05T10:00:00' }, done.id);
    expect(repo.getTransaction(done.id)).toMatchObject({ source: 'adjust', accountId: id, total: 20000 });
  });
});

describe('the deposit', () => {
  beforeEach(() => {
    for (const t of ['items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 1, 9, 0, 0) });
  });
  afterEach(() => vi.useRealTimers());
  const interest = (accountId: number, at: string, tiyn: number) =>
    repo.saveManual({ kind: 'income', amount: tiyn, categoryId: catId(sqlite, 'income.deposit'), note: null, store: null, counterparty: null, tags: [], occurredAt: at, accountId });

  it('the forecast by Kaspi\'s rule, the last accrual against our count, the year, the rates', () => {
    const id = acc.createAccount({ name: 'Депозит', icon: '🏦', type: 'deposit', openingBalance: 100000000, rate: 1410, spendable: true, kaspiNumber: 'D-003' });
    // November at a million all through; interest for it comes on 1 December
    interest(id, '2026-12-01T08:00:00', 1175000);
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
    const s = acc.depositSummary(id)!;
    expect(s.last).toEqual({ at: '2026-12-01T08:00:00', amount: 1175000, month: '2026-11', counted: 1175000 });
    // December: 1 011 750 ₸ from the 1st on, every day
    expect(s.forecast).toBe(Math.round((101175000 * 30 * 1410) / 10000 / 360));
    expect(s.year).toBe(1175000);
    expect(s.effective).toBe(1505);
  });

  it('no rate: no forecast; a month not kept all through: no comparison; not a deposit: nothing', () => {
    vi.setSystemTime(new Date(2026, 10, 20, 9, 0, 0));
    const id = acc.createAccount({ name: 'Депозит', icon: '🏦', type: 'deposit', openingBalance: 100000000, rate: null, spendable: true, kaspiNumber: null });
    interest(id, '2026-12-01T08:00:00', 1175000);
    vi.setSystemTime(new Date(2026, 11, 2, 9, 0, 0));
    expect(acc.depositSummary(id)).toMatchObject({ forecast: null, effective: null, last: { counted: null } });
    acc.updateAccount(id, { rate: 1410 });
    expect(acc.depositSummary(id)!.last!.counted).toBeNull();
    const card = acc.createAccount({ name: 'Gold', icon: '💳', type: 'card', openingBalance: 0, rate: null, spendable: true, kaspiNumber: null });
    expect(acc.depositSummary(card)).toBeNull();
  });
});

describe('checking against Kaspi pushes', () => {
  beforeEach(() => {
    for (const t of ['bank_notifications', 'items', 'transactions', 'accounts']) sqlite.exec(`DELETE FROM ${t}`);
    settings.updateSettings({ reconcileHidden: {}, depositNotMine: [] });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 9, 0, 0) });
  });
  afterEach(() => vi.useRealTimers());
  let n = 0;
  const push = (at: string, title: string, text: string, state = 'new') => {
    sqlite.prepare('INSERT INTO bank_notifications (uid, package, posted_at, title, text, state) VALUES (?, ?, ?, ?, ?, ?)').run(`r${n++}`, 'kz.kaspi.mobile', at, title, text, state);
    return (sqlite.prepare('SELECT max(id) id FROM bank_notifications').get() as { id: number }).id;
  };
  const interest = (number: string, balance: string) => push('2027-01-01T08:00:00', `Kaspi Депозит ${number}`, `Проценты за декабрь:\n12 129,41 ₸\nНа Депозите: ${balance} ₸`);
  const deposit = (kaspiNumber: string | null) =>
    acc.createAccount({ name: 'Kaspi Депозит', icon: '🏦', type: 'deposit', openingBalance: 100000000, rate: 1410, spendable: true, kaspiNumber });

  it('interest whose «На Депозите» agrees: nothing to say', () => {
    deposit('D-003');
    interest('D-003', '1 012 129,41');
    expect(inbox.autoRecordPushes()).toBe(1);
    vi.setSystemTime(new Date(2027, 0, 2, 10, 0, 0));
    expect(rec.mismatches()).toEqual([]);
  });

  it('the bank has less: the card with the ready number; «Поправить остаток» with it closes it', () => {
    const id = deposit('D-003');
    interest('D-003', '950 000');
    inbox.autoRecordPushes();
    vi.setSystemTime(new Date(2027, 0, 2, 10, 0, 0));
    const [m] = rec.mismatches();
    expect(m).toMatchObject({ accountId: id, bank: 95000000, ours: 101212941, diff: -6212941, expected: 95000000 });
    acc.adjustBalance(id, m.expected);
    expect(rec.mismatches()).toEqual([]);
  });

  it('«Скрыть» hides it until the next push; a push from before the account was started checks nothing', () => {
    const id = deposit('D-003');
    interest('D-003', '950 000');
    inbox.autoRecordPushes();
    rec.hideMismatch(rec.accountMismatch(id)!);
    expect(rec.mismatches()).toEqual([]);
    sqlite.exec("UPDATE accounts SET opened_at = '2027-01-05T00:00:00'");
    settings.updateSettings({ reconcileHidden: {} });
    expect(rec.mismatches()).toEqual([]);
  });

  it("Kaspi Gold: «Доступно» after a handled purchase; one still in the Inbox is no point; one Gold account", () => {
    const gold = acc.createAccount({ name: 'Gold', icon: '💳', type: 'card', openingBalance: 500000, rate: null, spendable: true, kaspiNumber: null });
    const other = acc.createAccount({ name: 'Другая', icon: '💳', type: 'card', openingBalance: 0, rate: null, spendable: true, kaspiNumber: null });
    rec.setKaspiGold(other, true);
    rec.setKaspiGold(gold, true);
    expect(acc.listAccounts().filter((a) => a.kaspiGold).map((a) => a.id)).toEqual([gold]);
    const p = push('2026-12-03T12:00:00', 'Kaspi Gold', 'Покупка: 1 890 ₸\nYANDEX.GO\nДоступно: 3 110 ₸');
    expect(rec.mismatches()).toEqual([]);
    const taxi = catId(sqlite, 'transport');
    inbox.recordPush(p, taxi);
    expect(rec.mismatches()).toEqual([]);
    // a receipt of 500 ₸ the bank never saw: Gold is off by it
    repo.saveManual({ kind: 'expense', amount: 50000, categoryId: taxi, note: null, store: null, counterparty: null, tags: [], occurredAt: '2026-12-03T11:00:00', accountId: gold });
    expect(rec.mismatches()).toMatchObject([{ accountId: gold, diff: 50000, expected: 311000 }]);
  });

  it('interest to a number no account has: asks which deposit it is; «это он» moves the interest onto it; «не мой» asks no more', () => {
    const id = deposit(null);
    const card = acc.createAccount({ name: 'Gold', icon: '💳', type: 'card', openingBalance: 0, rate: null, spendable: true, kaspiNumber: null });
    acc.setMainAccount(card);
    interest('D-007', '1 012 129,41');
    inbox.autoRecordPushes();
    expect(rec.depositToBind()).toMatchObject({ number: 'D-007', candidates: [{ id }] });
    rec.bindDeposit(id, 'D-007');
    expect(acc.listAccounts().find((a) => a.id === id)!.kaspiNumber).toBe('D-007');
    expect(acc.accountBalances().get(id)).toBe(101212941);
    expect(rec.depositToBind()).toBeNull();
    deposit(null);
    interest('D-009', '1 000');
    inbox.autoRecordPushes();
    expect(rec.depositToBind()!.number).toBe('D-009');
    rec.refuseDeposit('D-009');
    expect(rec.depositToBind()).toBeNull();
  });
});
