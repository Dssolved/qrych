import { addDatabaseChangeListener } from 'expo-sqlite';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

export type TableName = 'categories' | 'accounts' | 'transactions' | 'items' | 'category_rules' | 'merchants' | 'bank_notifications' | 'products';

// Per-table change counters fed by a single SQLite change listener.
const versions = new Map<string, number>();
const listeners = new Set<() => void>();
let flushScheduled = false;

addDatabaseChangeListener(({ tableName }) => {
  versions.set(tableName, (versions.get(tableName) ?? 0) + 1);
  // a single save touches many rows; notify once per tick
  if (!flushScheduled) {
    flushScheduled = true;
    setTimeout(() => {
      flushScheduled = false;
      listeners.forEach((l) => l());
    }, 0);
  }
});

/** Sum of the change counters of `tables`: changes whenever any of them is written. */
export const getTablesVersion = (tables: readonly TableName[]) =>
  tables.reduce((acc, t) => acc + (versions.get(t) ?? 0), 0);

/** Re-renders when any of `tables` changes; returns their version (see getTablesVersion). */
export function useTablesVersion(tables: readonly TableName[]): number {
  const key = tables.join();
  const get = useCallback(() => getTablesVersion(key.split(',') as TableName[]), [key]);
  return useSyncExternalStore(subscribe, get);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Runs a synchronous Drizzle query and re-runs it when any of `tables` changes
 * or when `params` (whatever the query closes over: id, month...) changes.
 * Drizzle's useLiveQuery only watches the FROM table, which misses joins.
 */
export function useDbQuery<T>(query: () => T, tables: TableName[], params?: string | number): T {
  const key = tables.join();
  const getVersion = useCallback(
    () => key.split(',').reduce((acc, t) => acc + (versions.get(t) ?? 0), 0),
    [key],
  );
  const version = useSyncExternalStore(subscribe, getVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => query(), [version, params]);
}
