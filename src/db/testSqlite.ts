/// <reference types="node" />
// Tests only: the app's drizzle driver over node:sqlite, with every migration applied. A test file mocks
// `./client` with the returned `db` and `fake` (vi.mock must stay in the test file itself).
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite/driver';

import * as schema from './schema';

export function makeTestDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const isRead = (s: string) => /^\s*(select|with)|returning/i.test(s);
  // a stand-in for expo-sqlite's database, only what drizzle calls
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
  for (const f of readdirSync('drizzle').filter((name) => name.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) sqlite.exec(stmt);
  }
  return { sqlite, fake, db: drizzle(fake, { schema }) };
}
