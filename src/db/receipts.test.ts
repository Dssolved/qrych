/// <reference types="node" />
// Asking OFD for a receipt on a real SQLite: what a failed request and a failed parse leave behind (R7).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import small from '../lib/__fixtures__/oofd-small.json';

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
// remembers like the phone's storage: the «once per version» marks matter here
const store = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: (k: string) => store.get(k) ?? null, setItemSync: (k: string, v: string) => void store.set(k, v) } }));
vi.mock('@/i18n', () => ({ default: { t: (k: string) => k }, i18n: { t: (k: string) => k }, useLocale: () => 'ru' }));
vi.mock('@/lib/kaspiNotifications', () => ({ drainCollected: () => [] }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0, useDbQuery: () => null }));

const r = await import('./repo');

const QR = 'http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842';
const answer = (body: unknown) => vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) }));
const row = (id: number) =>
  sqlite.prepare('SELECT status, last_error e, raw_json j, (SELECT count(*) FROM items WHERE transaction_id = t.id) n FROM transactions t WHERE id = ?').get(id) as {
    status: string;
    e: string | null;
    j: string | null;
    n: number;
  };

let id: number;
beforeEach(() => {
  sqlite.exec('DELETE FROM items; DELETE FROM transactions;');
  id = r.saveReceiptFromQr(QR).id;
});
afterEach(() => vi.unstubAllGlobals());

describe('asking OFD (R7)', () => {
  it('a dropped connection waits and is asked again', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    await r.resolveReceipt(id);
    expect(row(id)).toMatchObject({ status: 'pending', e: 'network|offline', j: null });
  });

  it('an answer the parser cannot read is not «no network»: not asked again, kept as a sample', async () => {
    const broken = { ticket: { items: [null] } };
    answer(broken);
    await r.resolveReceipt(id);
    const after = row(id);
    expect(after.status).toBe('error');
    expect(after.e).toMatch(/^badFormat\|/);
    expect(JSON.parse(after.j!)).toEqual(broken);
  });

  it('a kept answer the parser reads after an update loads by itself, without asking OFD', async () => {
    answer({ ticket: { items: [null] } });
    await r.resolveReceipt(id);
    // «the update»: the kept answer is now one the parser reads
    sqlite.prepare('UPDATE transactions SET raw_json = ? WHERE id = ?').run(JSON.stringify(small), id);
    vi.stubGlobal('fetch', async () => {
      throw new Error('must not ask OFD');
    });
    r.reparseUnreadReceipts();
    expect(row(id)).toMatchObject({ status: 'ok', e: null });
    expect(row(id).n).toBeGreaterThan(0);
  });

  it('a still unreadable answer stays as it is', async () => {
    answer({ ticket: { items: [null] } });
    await r.resolveReceipt(id);
    r.reparseUnreadReceipts();
    expect(row(id).status).toBe('error');
  });
});

describe('a receipt the phone did not trust the OFD certificate for (2026-11-29)', () => {
  it('is asked again whatever its age, until it comes; a plain network failure is not', async () => {
    const old = r.saveReceiptFromQr('http://consumer.oofd.kz?i=7&f=010101710193&s=100.00&t=20261101T100000').id;
    const trust = 'network|fetch failed: javax.net.ssl.SSLHandshakeException: Trust anchor for certification path not found.';
    sqlite.prepare("UPDATE transactions SET last_error = ? WHERE id = ?").run(trust, old);
    sqlite.prepare("UPDATE transactions SET last_error = 'network|offline' WHERE id = ?").run(id);
    expect(r.certificateFailedReceipts()).toEqual([old]);
    // a receipt entered by hand meanwhile keeps waiting for its items too
    sqlite.prepare("UPDATE transactions SET source = 'manual', status = 'ok' WHERE id = ?").run(old);
    expect(r.certificateFailedReceipts()).toEqual([old]);
    answer(small);
    await r.resolveReceipt(old);
    expect(r.certificateFailedReceipts()).toEqual([]);
  });
});

describe('after a restore (R9)', () => {
  it('names from an older backup are cleaned again, though this version already cleaned once', () => {
    r.recleanReceiptItemNames(); // the version mark is current now
    // a row as an older version saved it: the raw line as the name
    sqlite.prepare("INSERT INTO items (transaction_id, name, name_raw, price, sum) VALUES (?, 'Жев.рез. Orbit (шт)', 'Жев.рез. Orbit (шт)', 100, 100)").run(id);
    r.recleanReceiptItemNames();
    expect((sqlite.prepare('SELECT name FROM items').get() as { name: string }).name).toBe('Жев.рез. Orbit (шт)');
    r.refreshAfterRestore();
    expect((sqlite.prepare('SELECT name FROM items').get() as { name: string }).name).not.toBe('Жев.рез. Orbit (шт)');
  });
});

describe('a Kazakh line gets the Russian name of its catalog card (wave 14)', () => {
  it('names a Kazakh item from its card, leaves a Russian one, and runs again harmlessly', () => {
    sqlite.exec('DELETE FROM products;');
    sqlite.prepare("INSERT INTO products (ntin, name, status, attempts, checked_at) VALUES ('04600000000017', 'ФАСОЛЬ ДЕМОБРЕНД КРАСНАЯ 400ГР Ж/Б', 'found', 0, '2026-12-07T12:00:00')").run();
    sqlite.prepare("INSERT INTO products (ntin, name, status, attempts, checked_at) VALUES ('04600000000024', 'МОЛОКО ДЕМО 1Л', 'found', 0, '2026-12-07T12:00:00')").run();
    const add = (ntin: string, name: string) =>
      sqlite.prepare('INSERT INTO items (transaction_id, ntin, name, name_raw, price, sum) VALUES (?, ?, ?, ?, 100, 100)').run(id, ntin, name, name);
    add('04600000000017', 'Демобренд қызыл үрмебұршақ т/қ 425 мл');
    add('04600000000024', 'Молоко Демо 1 л');
    r.nameItemsFromCards();
    r.nameItemsFromCards();
    const names = (sqlite.prepare('SELECT name FROM items ORDER BY id').all() as { name: string }[]).map((x) => x.name);
    expect(names).toEqual(['Фасоль демобренд красная 425 мл', 'Молоко Демо 1 л']);
  });
});

describe('a group left unsaved by a killed app (G1)', () => {
  it("puts the operations' tags back at the next start", () => {
    const cat = (sqlite.prepare("SELECT id FROM categories WHERE kind = 'expense' AND parent_id IS NULL LIMIT 1").get() as { id: number }).id;
    const line = (tags: string[]) => ({ kind: 'expense' as const, amount: 100, categoryId: cat, note: null, store: null, counterparty: null, tags, occurredAt: '2026-05-10T12:00:00' });
    const first = r.saveManual(line(['старый']));
    const second = r.saveManual(line([]));
    r.applyGroupTags(new Map(), [first, second], ['поездка'], []);
    expect(r.operationsTags([first, second]).sort()).toEqual(['поездка', 'старый']);
    // the app is killed here: no rollback ran; the next start
    r.restoreGroupTagsDraft();
    expect(r.operationsTags([first])).toEqual(['старый']);
    expect(r.operationsTags([second])).toEqual([]);
    // and only once
    r.applyGroupTags(new Map(), [second], ['снова'], []);
    r.forgetGroupTagsDraft();
    r.restoreGroupTagsDraft();
    expect(r.operationsTags([second])).toEqual(['снова']);
  });
});
