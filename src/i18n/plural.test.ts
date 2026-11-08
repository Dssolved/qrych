import { describe, expect, it } from 'vitest';

import { ensurePluralRules, pluralCategory } from './plural';

describe('plural categories', () => {
  it.each([
    [1, 'one'],
    [21, 'one'],
    [101, 'one'],
    [2, 'few'],
    [4, 'few'],
    [22, 'few'],
    [5, 'many'],
    [7, 'many'],
    [11, 'many'],
    [12, 'many'],
    [14, 'many'],
    [111, 'many'],
    [0, 'many'],
    [1.5, 'other'],
  ])('ru %d is %s', (n, category) => expect(pluralCategory('ru', n)).toBe(category));

  it('en has one and the rest', () => {
    expect(pluralCategory('en', 1)).toBe('one');
    expect(pluralCategory('en', 7)).toBe('other');
  });
});

describe('the stand-in', () => {
  it('goes in where Intl has no PluralRules and answers as i18next asks', () => {
    const intl: { PluralRules?: unknown } = {};
    ensurePluralRules(intl);
    const Rules = intl.PluralRules as new (locale: string) => { select: (n: number) => string; resolvedOptions: () => { pluralCategories: string[] } };
    expect(new Rules('ru').select(7)).toBe('many');
    expect(new Rules('ru').resolvedOptions().pluralCategories).toEqual(['one', 'few', 'many', 'other']);
    expect(new Rules('en').resolvedOptions().pluralCategories).toEqual(['one', 'other']);
  });

  it('leaves a real one alone', () => {
    const real = class {};
    const intl = { PluralRules: real };
    ensurePluralRules(intl);
    expect(intl.PluralRules).toBe(real);
  });
});
