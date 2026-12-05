// Backup as data: dump, check, restore. Plain SQL through a tiny executor, so the same code runs on
// expo-sqlite in the app and on node:sqlite in tests. Files and dialogs live in backupFiles.ts.
import { getTableColumns, getTableName } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import journal from '../../drizzle/meta/_journal.json';

import { accounts, bankNotifications, categories, categoryRules, items, merchants, products, transactions } from './schema';

/** What restore needs from a database: run SQL, read rows. */
export type Sql = {
  exec: (sql: string) => void;
  run: (sql: string, params: unknown[]) => void;
  all: (sql: string, params?: unknown[]) => Record<string, unknown>[];
};

/** The last migration this app has applied: a backup stores it as its `schema`. */
export const CURRENT_SCHEMA = Math.max(...journal.entries.map((e) => e.idx));
/** Backups written before `schema` was added were all taken before category set v2 (0006). */
const SCHEMA_WITHOUT_FIELD = 5;
/**
 * Migrations that only change data. A backup from an older schema gets these replayed over its rows
 * after loading; the structural ones (ALTER / CREATE) are already in the live database, and a column
 * a backup lacks takes its default.
 */
export const DATA_MIGRATIONS = [3, 6, 8, 10, 15, 19, 20];

// table key in the file → table; the order is the insert order (parents first)
const TABLES = {
  categories,
  accounts,
  transactions,
  items,
  categoryRules,
  merchants,
  bankNotifications,
  // the national catalog cache: in the backup, so a restored phone needs no network to place its items
  products,
} as const satisfies Record<string, SQLiteTable>;
type TableKey = keyof typeof TABLES;
const TABLE_KEYS = Object.keys(TABLES) as TableKey[];
/** may be missing in backups older than the table */
const OPTIONAL: TableKey[] = ['bankNotifications', 'products', 'accounts'];

export type Backup = {
  app: 'qrych';
  version: number;
  schema?: number;
  exportedAt: string;
} & Record<TableKey, Record<string, unknown>[]>;

export type BackupSummary = { exportedAt: string; schema: number; transactions: number; items: number; categories: number };

export type BackupError = 'notBackup' | 'broken' | 'newer';

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Every table as rows with the app's field names (the same shape drizzle selects give). */
export function dumpDatabase(sql: Sql, exportedAt: string): Backup {
  const dump = { app: 'qrych', version: 1, schema: CURRENT_SCHEMA, exportedAt } as Backup;
  const present = new Set(sql.all("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => String(r.name)));
  for (const key of TABLE_KEYS) {
    // an optional table a database does not have yet (tests dump old schemas) is an empty one
    if (OPTIONAL.includes(key) && !present.has(getTableName(TABLES[key]))) {
      dump[key] = [];
      continue;
    }
    const columns = Object.entries(getTableColumns(TABLES[key]));
    dump[key] = sql.all(`SELECT * FROM ${q(getTableName(TABLES[key]))} ORDER BY rowid`).map((row) =>
      Object.fromEntries(columns.map(([field, col]) => [field, row[col.name] ?? null])),
    );
  }
  return dump;
}

/** Reads a backup file's text; never throws. */
export function parseBackup(text: string): { backup: Backup; summary: BackupSummary } | { error: BackupError } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'notBackup' };
  }
  if (!data || typeof data !== 'object' || (data as { app?: unknown }).app !== 'qrych') return { error: 'notBackup' };
  const b = data as Partial<Backup>;
  for (const key of TABLE_KEYS) {
    if (b[key] === undefined && OPTIONAL.includes(key)) b[key] = [];
    const rows = b[key];
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object')) return { error: 'broken' };
  }
  const schema = typeof b.schema === 'number' ? b.schema : SCHEMA_WITHOUT_FIELD;
  if (schema > CURRENT_SCHEMA) return { error: 'newer' };
  const backup = b as Backup;
  return {
    backup,
    summary: {
      exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
      schema,
      transactions: backup.transactions.length,
      items: backup.items.length,
      categories: backup.categories.length,
    },
  };
}

const toSqlValue = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v);

/**
 * Replaces everything in the database with the backup, in one transaction: delete all, insert the
 * rows with their own ids, replay data migrations newer than the backup's schema. Any error rolls
 * back and is rethrown: the data stays as it was.
 * migrationSql: SQL text of the data migrations by index (drizzle/*.sql).
 */
export function restoreBackup(sql: Sql, backup: Backup, migrationSql: Record<number, string>) {
  const schema = typeof backup.schema === 'number' ? backup.schema : SCHEMA_WITHOUT_FIELD;
  sql.exec('BEGIN IMMEDIATE');
  try {
    // references are checked at commit: rows go in by table, a category's parent may come later
    sql.exec('PRAGMA defer_foreign_keys = ON');
    for (const key of [...TABLE_KEYS].reverse()) sql.exec(`DELETE FROM ${q(getTableName(TABLES[key]))}`);
    // new ids continue after the backup's, as they did where it was taken (a replayed migration adds rows)
    sql.exec(`DELETE FROM sqlite_sequence WHERE name IN (${TABLE_KEYS.map((k) => `'${getTableName(TABLES[k])}'`).join(', ')})`);
    for (const key of TABLE_KEYS) {
      const columns = Object.entries(getTableColumns(TABLES[key]));
      for (const row of backup[key]) {
        // a field the backup does not have (or has as null where null is not allowed) keeps the column's default
        const present = columns.filter(
          ([field, col]) => row[field] !== undefined && !(row[field] === null && col.notNull && col.hasDefault),
        );
        if (!present.length) continue;
        sql.run(
          `INSERT INTO ${q(getTableName(TABLES[key]))} (${present.map(([, c]) => q(c.name)).join(', ')}) VALUES (${present.map(() => '?').join(', ')})`,
          present.map(([field]) => toSqlValue(row[field])),
        );
      }
    }
    for (const idx of DATA_MIGRATIONS) {
      if (idx <= schema) continue;
      for (const stmt of (migrationSql[idx] ?? '').split('--> statement-breakpoint')) {
        if (stmt.trim()) sql.exec(stmt);
      }
    }
    sql.exec('COMMIT');
  } catch (e) {
    sql.exec('ROLLBACK');
    throw e;
  }
}
