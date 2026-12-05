/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { en } from './en';
import { ru } from './ru';
import { ON_DEMAND_KEYS, RETIRED_KEYS } from '@/db/defaultCategories';

// Every built-in category a fresh install ends up with must have a translation in both languages.
function builtInKeys(): string[] {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) {
      if (stmt.trim()) db.exec(stmt);
    }
  }
  return db.prepare('SELECT key FROM categories WHERE key IS NOT NULL').all().map((r) => String(r.key));
}

describe('category translations', () => {
  it('covers every built-in key', () => {
    const keys = builtInKeys();
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) {
      const k = key.replaceAll('.', '/') as keyof typeof ru.cat;
      expect(ru.cat[k], `ru ${key}`).toBeTruthy();
      expect(en.cat[k], `en ${key}`).toBeTruthy();
    }
  });

  it('has no leftovers of removed categories', () => {
    const onDemand = Object.values(ON_DEMAND_KEYS).flatMap((byKind) => Object.values(byKind));
    const keys = new Set([...builtInKeys(), ...RETIRED_KEYS, ...onDemand].map((k) => k.replaceAll('.', '/')));
    expect(Object.keys(ru.cat).filter((k) => !keys.has(k))).toEqual([]);
  });
});
