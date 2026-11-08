/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';

import { DEFAULT_CATEGORIES } from './defaultCategories';

it('is what the migrations give a fresh install', () => {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync('drizzle').filter((name) => name.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) db.exec(stmt);
  }
  const fresh = db.prepare('SELECT c.key, p.key AS parent, c.kind, c.name, c.icon, c.color, c.sort_order AS sortOrder, c.fixed FROM categories c LEFT JOIN categories p ON p.id = c.parent_id ORDER BY c.parent_id IS NOT NULL, c.id').all();
  expect(fresh.map((row) => ({ ...row, fixed: !!row.fixed }))).toEqual(DEFAULT_CATEGORIES);
});
