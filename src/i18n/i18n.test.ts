/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { en } from './en';
import { ru } from './ru';

// Every built-in category key from the migrations must have a translation in both languages.
const migrationKeys = [
  ...readFileSync('drizzle/0003_category_keys_data.sql', 'utf8').matchAll(/`key` = '([a-z.]+)'/g),
  ...readFileSync('drizzle/0003_category_keys_data.sql', 'utf8').matchAll(/'income', '([a-z.]+)'/g),
].map((m) => m[1]);

describe('category translations', () => {
  it('covers every built-in key', () => {
    expect(migrationKeys.length).toBeGreaterThan(40);
    for (const key of migrationKeys) {
      const k = key.replaceAll('.', '/') as keyof typeof ru.cat;
      expect(ru.cat[k], `ru ${key}`).toBeTruthy();
      expect(en.cat[k], `en ${key}`).toBeTruthy();
    }
  });
});
