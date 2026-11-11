/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The real queries run through drizzle's proxy driver: it hands over the SQL, which is explained
// against a migrated in-memory database (the same migrations the app applies).
const sqlite = new DatabaseSync(':memory:');
let captured: { sql: string; params: unknown[] }[] = [];
const proxy = drizzle(async (sql, params) => {
  captured.push({ sql, params });
  return { rows: [] };
});
vi.mock('./client', () => ({ db: proxy }));
// the repo too, for the group screen's month query
vi.mock('expo', () => ({}));
vi.mock('expo-modules-core', () => ({}));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
vi.mock('expo-sharing', () => ({}));
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItemSync: () => null, setItemSync: () => {} } }));
vi.mock('@/lib/kaspiNotifications', () => ({ drainCollected: () => [] }));
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => {} }));
vi.mock('@/i18n', () => ({ default: { t: (k: string) => k }, i18n: { t: (k: string) => k }, useLocale: () => 'ru' }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0, useDbQuery: () => null }));
vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

const a = await import('./analytics');
const repo = await import('./repo');

type PlanRow = { detail: string };
function plan(run: () => unknown): string[] {
  captured = [];
  try {
    void run();
  } catch {
    // post-processing of the proxy's (async, empty) result may throw; only the SQL matters here
  }
  expect(captured).toHaveLength(1);
  const { sql, params } = captured[0];
  return (sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as never[])) as PlanRow[]).map((r) => r.detail);
}

/** No full pass over a table: rows are searched through an index. */
function expectNoScan(details: string[]) {
  expect(details.some((d) => /^SCAN (transactions|items)\b/.test(d)), details.join(' | ')).toBe(false);
}

/** ...and the date range is what narrows transactions down. */
function expectIndexed(details: string[]) {
  expectNoScan(details);
  expect(details.some((d) => d.includes('transactions_occurred_at_idx')), details.join(' | ')).toBe(true);
}

beforeAll(() => {
  for (const f of readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) sqlite.exec(stmt);
    }
  }
});

const october = { kind: 'month' as const, start: '2026-10-01', end: '2026-11-01' };

describe('month ranges', () => {
  it('a month is a half-open day range, across the year end', () => {
    expect(a.monthRange('2026-11')).toEqual({ start: '2026-11-01', end: '2026-12-01' });
    expect(a.monthRange('2026-12')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });
});

describe('period queries use the date index', () => {
  it('main list: transactions and item sums of a month', () => {
    expectIndexed(plan(() => a.listMonthTransactions('2026-11')));
    const sums = plan(() => a.listMonthItemSums('2026-11'));
    expectIndexed(sums);
    expect(sums.join(' | ')).toContain('items_transaction_idx');
  });

  it('stats: totals, categories, stores, products, purchases', () => {
    expectIndexed(plan(() => a.periodTotal(october, 'expense')));
    expectIndexed(plan(() => a.pendingTotal(october, 'expense')));
    expectIndexed(plan(() => a.categorySums(october, 'expense')));
    expectIndexed(plan(() => a.monthlyTotals(['2026-09', '2026-10'], 'expense')));
    // with categories SQLite may start from items_category_idx instead: still no full pass
    expectNoScan(plan(() => a.monthlyTotals(['2026-09', '2026-10'], 'expense', [1, 2])));
    expectIndexed(plan(() => a.merchantSums(october)));
    expectIndexed(plan(() => a.topProducts(october)));
    expectNoScan(plan(() => a.categoryPurchases(october, [1, 2], 'expense')));
    expectNoScan(plan(() => a.typeSums(october, [1, 2], 'expense')));
    expectNoScan(plan(() => a.typeProducts(october, [1, 2], 'expense', 'milk')));
  });

  it('stats over time: totals and category sums by month or day, receipts, places', () => {
    expectIndexed(plan(() => a.unitTotals('2025-11-01', '2026-11-01', 'expense', 'month')));
    expectIndexed(plan(() => a.unitTotals('2026-09-01', '2026-11-01', 'expense', 'day')));
    expectIndexed(plan(() => a.unitCategorySums('2025-11-01', '2026-11-01', 'expense', 'month')));
    expectNoScan(plan(() => a.unitCategorySums('2025-11-01', '2026-11-01', 'expense', 'month', [1, 2])));
    expectIndexed(plan(() => a.receiptCount(october)));
    expectNoScan(plan(() => a.placeSums(october, [1, 2], 'expense')));
    // the first operation: walks the date index from its start, no sort
    for (const source of [undefined, 'qr'] as const) {
      const details = plan(() => a.firstDay(source));
      expect(details.join(' | ')).toContain('transactions_occurred_at_idx');
      expect(details.join(' | ')).not.toContain('TEMP B-TREE');
    }
  });

  it('group screen: operations of a month to add (R14)', () => {
    expectIndexed(plan(() => repo.groupCandidates('2026-10', [])));
  });
});
