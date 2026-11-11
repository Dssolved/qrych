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
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: () => null, setItemSync: () => {} } }));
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
