// The main list's month, computed once and kept: queries + day sections + list items. A month
// already seen (or prefetched next to the current one) opens without touching SQLite; any write to
// transactions or items changes the tables' version and invalidates every cached month.
import { buildSections, listItems } from '@/lib/listSections';
import { devLog } from '@/lib/perf';

import { listMonthItemSums, listMonthTransactions } from './analytics';
import { getTablesVersion, type TableName } from './useDbQuery';

export const MONTH_TABLES: readonly TableName[] = ['transactions', 'items', 'accounts'];

type Cats = Parameters<typeof buildSections>[2];
export type MonthView = ReturnType<typeof buildSections> & ReturnType<typeof listItems>;

type Entry = { version: number; cats: Cats; label: string; view: MonthView };

const cache = new Map<string, Entry>();
/** current, its neighbours and a couple more just visited */
const LIMIT = 6;

/** version: of MONTH_TABLES (useTablesVersion), so a render reads what it subscribed to */
export function monthView(month: string, cats: Cats, receiptLabel: string, version = getTablesVersion(MONTH_TABLES)): MonthView {
  const hit = cache.get(month);
  if (hit && hit.version === version && hit.cats === cats && hit.label === receiptLabel) {
    // most recently used last
    cache.delete(month);
    cache.set(month, hit);
    return hit.view;
  }
  const t0 = performance.now();
  const txs = listMonthTransactions(month);
  const sums = listMonthItemSums(month);
  const t1 = performance.now();
  const built = buildSections(txs, sums, cats, receiptLabel);
  const view = { ...built, ...listItems(built.sections) };
  devLog(`month ${month} (${txs.length} tx, ${sums.length} items): queries ${Math.round(t1 - t0)}ms, build ${Math.round(performance.now() - t1)}ms`);
  cache.delete(month);
  cache.set(month, { version, cats, label: receiptLabel, view });
  while (cache.size > LIMIT) cache.delete(cache.keys().next().value as string);
  return view;
}

/** Forget every cached month (after a backup replaced the data). */
export const clearMonthCache = () => cache.clear();
