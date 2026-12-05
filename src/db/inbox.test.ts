/// <reference types="node" />
// The Inbox on a real SQLite: Kaspi pushes in the shapes of real ones, with made-up amounts, shops and names.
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
vi.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => {} }));
vi.mock('@/i18n', () => ({ default: { t: (k: string) => k }, i18n: { t: (k: string) => k }, useLocale: () => 'ru' }));

const inbox = await import('./inbox');
const dupes = await import('./pushDupes');

for (const f of readdirSync('drizzle').filter((name) => name.endsWith('.sql')).sort()) {
  for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) sqlite.exec(stmt);
}
const rootId = (kind: string, offset: number) =>
  (sqlite.prepare(`SELECT id FROM categories WHERE kind = ? AND parent_id IS NULL ORDER BY id LIMIT 1 OFFSET ${offset}`).get(kind) as { id: number }).id;
const transport = rootId('expense', 0);
const food = rootId('expense', 1);
const salary = rootId('income', 0);

let n = 0;
const push = (text: string, postedAt = '2026-11-15T15:00:00', title = 'Kaspi Gold', state = 'new') => {
  n++;
  sqlite
    .prepare('INSERT INTO bank_notifications (uid, package, posted_at, title, text, state) VALUES (?, ?, ?, ?, ?, ?)')
    .run(`u${n}`, 'kz.kaspi.mobile', postedAt, title, text, state);
  return (sqlite.prepare('SELECT max(id) id FROM bank_notifications').get() as { id: number }).id;
};
const tx = (id: number) => sqlite.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as any;
const itemsOf = (id: number) => sqlite.prepare('SELECT sum, category_id FROM items WHERE transaction_id = ? ORDER BY position').all(id) as any[];
const stateOf = (id: number) => (sqlite.prepare('SELECT state FROM bank_notifications WHERE id = ?').get(id) as { state: string }).state;
const spent = () => (sqlite.prepare("SELECT coalesce(sum(i.sum + i.adjust), 0) s FROM items i JOIN transactions t ON t.id = i.transaction_id WHERE t.kind = 'expense'").get() as { s: number }).s;

beforeEach(() => {
  sqlite.exec('DELETE FROM bank_notifications; DELETE FROM items; DELETE FROM transactions; DELETE FROM category_rules;');
});

describe('Inbox', () => {
  it('shows only money pushes, newest first; ads, codes and old pushes stay out', () => {
    push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸', '2026-11-15T10:00:00');
    push('Пополнение: 1 250 ₸\nИван И.', '2026-11-15T11:00:00');
    push('Скидки до 50%', '2026-11-15T12:00:00', 'Огромные скидки');
    push('Вы совершаете платеж в Shop 5 $\nКод: 123456');
    push('Покупка: 999 ₸\nOLD SHOP\nДоступно: 1 ₸', '2026-11-01T10:00:00', 'Kaspi Gold', 'old');
    expect(inbox.inboxEntries().map((e) => e.push.kind)).toEqual(['transfer', 'purchase']);
  });

  it('a purchase is written only on confirm, and its shop remembers the category', () => {
    const id = push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸');
    expect(inbox.inboxEntries()[0].suggested).toBeNull();
    const txId = inbox.recordPush(id, transport)!;
    expect(tx(txId)).toMatchObject({ kind: 'expense', source: 'kaspi', total: 125000, store_name: 'TAXI.CO', occurred_at: '2026-11-15T15:00:00' });
    expect(itemsOf(txId)).toEqual([{ sum: 125000, category_id: transport }]);
    expect(stateOf(id)).toBe('done');
    expect(inbox.inboxEntries()).toEqual([]);
    push('Покупка: 900 ₸\ntaxi.co\nДоступно: 1 ₸');
    expect(inbox.inboxEntries()[0].suggested).toBe(transport);
  });

  it('a purchase in dollars keeps the dollars in the note', () => {
    const txId = inbox.recordPush(push('Покупка: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 1 ₸'), food)!;
    expect(tx(txId)).toMatchObject({ total: 230000, note: '5 $' });
  });

  it('an Onay ride: the fare, or the amount the user put in', () => {
    const id = push('Билет Onay. Оплата проезда', '2026-11-15T09:00:00', 'Платежи');
    expect(tx(inbox.recordPush(id, transport, { amount: 15000 })!)).toMatchObject({ total: 15000, store_name: 'Onay' });
  });

  it('a transfer as income keeps who sent it', () => {
    const txId = inbox.recordPush(push('Пополнение: 1 250 ₸\nИван И.'), salary)!;
    expect(tx(txId)).toMatchObject({ kind: 'income', counterparty: 'Иван И.', total: 125000 });
  });

  it('money given back for a purchase: minus that much in its category, gone with the purchase', () => {
    const purchase = inbox.recordPush(push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸', '2026-11-15T10:00:00'), transport)!;
    const transfer = push('Пополнение: 1 250 ₸\nИван И.', '2026-11-15T11:00:00');
    expect(inbox.refundCandidates(125000, '2026-11-15T11:00:00')[0]).toMatchObject({ id: purchase, categoryId: transport, name: 'TAXI.CO' });
    const refund = inbox.refundPush(transfer, purchase)!;
    expect(tx(refund)).toMatchObject({ kind: 'expense', total: -125000, refund_of: purchase, counterparty: 'Иван И.' });
    expect(itemsOf(refund)).toEqual([{ sum: -125000, category_id: transport }]);
    expect(spent()).toBe(0);
    // a refund is not offered as a purchase to give back for
    expect(inbox.refundCandidates(100, '2026-11-15T12:00:00').map((c) => c.id)).toEqual([purchase]);
    sqlite.prepare('DELETE FROM transactions WHERE id = ?').run(purchase);
    expect(tx(refund)).toBeUndefined();
  });

  it('candidates: at least the amount, within two weeks, the closest sum first', () => {
    const big = inbox.recordPush(push('Покупка: 5 000 ₸\nSHOP\nДоступно: 1 ₸', '2026-11-14T10:00:00'), food)!;
    const close = inbox.recordPush(push('Покупка: 1 300 ₸\nTAXI.CO\nДоступно: 1 ₸', '2026-11-13T10:00:00'), transport)!;
    inbox.recordPush(push('Покупка: 500 ₸\nKIOSK\nДоступно: 1 ₸', '2026-11-14T11:00:00'), food);
    inbox.recordPush(push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸', '2026-10-01T10:00:00'), transport);
    expect(inbox.refundCandidates(125000, '2026-11-15T11:00:00').map((c) => c.id)).toEqual([close, big]);
  });

  it('a cancel finds its purchase; one still in the Inbox is skipped with it', () => {
    const purchase = inbox.recordPush(push('Покупка: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 1 ₸', '2026-11-10T10:00:00'), food)!;
    const cancel = push('Отмена покупки: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 1 ₸', '2026-11-10T10:05:00');
    expect(inbox.cancelledPurchase('Some Software Inc', 230000, '2026-11-10T10:05:00')?.id).toBe(purchase);
    inbox.refundPush(cancel, purchase);
    expect(spent()).toBe(0);

    const waiting = push('Покупка: 900 ₸\nSHOP\nДоступно: 1 ₸', '2026-11-11T10:00:00');
    const cancel2 = push('Отмена покупки: 900 ₸\nSHOP\nДоступно: 1 ₸', '2026-11-11T10:01:00');
    expect(inbox.waitingPurchase(cancel2, 'SHOP', 90000)).toBe(waiting);
    inbox.skipPush(cancel2, waiting);
    expect(inbox.inboxEntries()).toEqual([]);
  });

  it('a shop goes under its place: renamed in «Места» — the next push follows, and a cancel still finds the purchase', () => {
    const first = inbox.recordPush(push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸', '2026-11-10T10:00:00'), transport)!;
    sqlite.prepare("UPDATE transactions SET store_name = 'Такси' WHERE id = ?").run(first);
    const second = inbox.recordPush(push('Покупка: 900 ₸\ntaxi.co\nДоступно: 1 ₸', '2026-11-11T10:00:00'), transport)!;
    expect(tx(second).store_name).toBe('Такси');
    expect(inbox.cancelledPurchase('TAXI.CO', 90000, '2026-11-11T10:05:00')?.id).toBe(second);
  });

  it('a shop known in another case takes that name; an Onay ride follows its renamed place', () => {
    sqlite.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at, store_name) VALUES ('expense', 'manual', 'ok', 100, '2026-11-01T10:00:00', 'Small')").run();
    expect(tx(inbox.recordPush(push('Покупка: 900 ₸\nSMALL\nДоступно: 1 ₸'), food)!).store_name).toBe('Small');
    expect(tx(inbox.recordPush(push('Покупка: 900 ₸\nKIOSK\nДоступно: 1 ₸'), food)!).store_name).toBe('KIOSK');
    const ride = inbox.recordPush(push('Билет Onay. Оплата проезда', '2026-11-15T09:00:00', 'Платежи'), transport, { amount: 15000 })!;
    sqlite.prepare("UPDATE transactions SET store_name = 'Автобус' WHERE id = ?").run(ride);
    expect(tx(inbox.recordPush(push('Билет Onay. Оплата проезда', '2026-11-16T09:00:00', 'Платежи'), transport, { amount: 15000 })!).store_name).toBe('Автобус');
  });

  it('undo puts the push back and takes away what it made', () => {
    const id = push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸');
    const txId = inbox.recordPush(id, transport)!;
    inbox.undoPush(id);
    expect(tx(txId)).toBeUndefined();
    expect(inbox.inboxEntries().map((e) => e.id)).toEqual([id]);
    inbox.skipPush(id);
    expect(inbox.inboxEntries()).toEqual([]);
    inbox.undoPush(id);
    expect(inbox.inboxEntries().map((e) => e.id)).toEqual([id]);
  });

  it('a push handled once is not handled twice', () => {
    const id = push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸');
    inbox.recordPush(id, transport);
    expect(inbox.recordPush(id, transport)).toBeNull();
    expect((sqlite.prepare('SELECT count(*) n FROM transactions').get() as { n: number }).n).toBe(1);
  });

  it('deposit interest is written by itself into «Депозит»; with that category archived it waits', () => {
    const deposit = (sqlite.prepare("SELECT id FROM categories WHERE key = 'income.deposit'").get() as { id: number }).id;
    const id = push('Проценты за март: \n 4 321,09 ₸\nНа Депозите: 654 321,98 ₸', '2026-11-01T09:00:00', 'Kaspi Депозит D-007');
    const other = push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸');
    expect(inbox.autoRecordPushes()).toBe(1);
    const row = sqlite.prepare('SELECT transaction_id FROM bank_notifications WHERE id = ?').get(id) as { transaction_id: number };
    expect(tx(row.transaction_id)).toMatchObject({ kind: 'income', source: 'kaspi', total: 432109, note: 'D-007' });
    expect(itemsOf(row.transaction_id)).toEqual([{ sum: 432109, category_id: deposit }]);
    expect(inbox.inboxEntries().map((e) => e.id)).toEqual([other]);

    sqlite.prepare('UPDATE categories SET archived = 1 WHERE id = ?').run(deposit);
    const waiting = push('Проценты за апрель: \n 1 000,00 ₸\nНа Депозите: 1 ₸', '2026-12-01T09:00:00', 'Kaspi Депозит D-008');
    sqlite.exec('DELETE FROM category_rules');
    expect(inbox.autoRecordPushes()).toBe(0);
    expect(inbox.inboxEntries().map((e) => e.id)).toContain(waiting);
    sqlite.prepare('UPDATE categories SET archived = 0 WHERE id = ?').run(deposit);
  });

  it('the old-pushes migration hides what was collected before the Inbox', () => {
    const id = push('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 1 ₸');
    sqlite.exec(readFileSync('drizzle/0019_kaspi_inbox_old.sql', 'utf8'));
    expect(stateOf(id)).toBe('old');
  });
});

describe('Kaspi duplicates', () => {
  const ids = () => (sqlite.prepare('SELECT id FROM bank_notifications ORDER BY id').all() as { id: number }[]).map((r) => r.id);
  const topUp = 'Пополнение: 1 000 ₸\nИван И.';
  const buy = 'Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸';
  const gold = (text: string, postedAt: string) => ({ package: 'kz.kaspi.mobile', title: 'Kaspi Gold', text, postedAt });

  it('the same title and text within 10 s is the same push; later, another title or another balance is not', () => {
    push(topUp, '2026-11-15T15:00:00');
    expect(dupes.isDuplicatePush(db, gold(topUp, '2026-11-15T15:00:01'))).toBe(true);
    expect(dupes.isDuplicatePush(db, gold(topUp, '2026-11-15T14:59:55'))).toBe(true);
    expect(dupes.isDuplicatePush(db, gold(topUp, '2026-11-15T15:00:30'))).toBe(false);
    expect(dupes.isDuplicatePush(db, { ...gold(topUp, '2026-11-15T15:00:01'), title: 'Депозиты' })).toBe(false);
    push(buy, '2026-11-15T16:00:00');
    expect(dupes.isDuplicatePush(db, gold('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 7 500 ₸', '2026-11-15T16:00:02'))).toBe(false);
  });

  it('cleans the saved ones: the furthest gone stays, nothing written is lost', () => {
    const ad = [push('Скидки', '2026-11-15T10:00:00', 'Ура'), push('Скидки', '2026-11-15T10:00:00', 'Ура'), push('Скидки', '2026-11-15T10:00:01', 'Ура')];
    push(topUp, '2026-11-15T11:00:00');
    const skipped = push(topUp, '2026-11-15T11:00:01', 'Kaspi Gold', 'skipped');
    push(buy, '2026-11-15T12:00:00');
    const written = push(buy, '2026-11-15T12:00:00');
    const txId = inbox.recordPush(written, transport)!;
    const nextDay = push('Скидки', '2026-11-16T10:00:00', 'Ура');
    dupes.removeDuplicatePushes();
    expect(ids()).toEqual([ad[0], skipped, written, nextDay]);
    expect(stateOf(skipped)).toBe('skipped');
    expect(tx(txId)).toBeTruthy();
    expect(inbox.inboxEntries()).toEqual([]);
  });
});

