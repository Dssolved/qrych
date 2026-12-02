import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { en } from '@/i18n/en';

import { formatQuantity, isCountable, unitLabel } from './units';

// English, as the interface would give it
const t = ((key: string) => en.units[key.replace('units.', '') as keyof typeof en.units]) as unknown as TFunction;

describe('a receipt unit in the interface language', () => {
  it('known units, short or in full, with or without a dot, any case', () => {
    expect(unitLabel('шт', t)).toBe('pcs');
    expect(unitLabel('Штука', t)).toBe('pcs');
    expect(unitLabel('кг', t)).toBe('kg');
    expect(unitLabel('гр.', t)).toBe('g');
    expect(unitLabel(' л ', t)).toBe('l');
    expect(unitLabel('упаковка', t)).toBe('pack');
  });

  it('no unit is a piece; an unknown one stays as the receipt wrote it', () => {
    expect(unitLabel(null, t)).toBe('pcs');
    expect(unitLabel('', t)).toBe('pcs');
    expect(unitLabel('пог.м', t)).toBe('пог.м');
  });

  it('a quantity writes its decimals the way the language does', () => {
    expect(formatQuantity(0.535, 'ru-RU')).toBe('0,535');
    expect(formatQuantity(0.535, 'en-US')).toBe('0.535');
    expect(formatQuantity(4, 'ru-RU')).toBe('4');
  });
});

describe('a line counted in whole pieces', () => {
  it('pieces, packs and no unit, in a whole number', () => {
    expect(isCountable('шт', 2)).toBe(true);
    expect(isCountable('уп.', 1)).toBe(true);
    expect(isCountable(null, 3)).toBe(true);
  });

  it('not weighed lines, fractions or units we do not know', () => {
    expect(isCountable('кг', 1)).toBe(false);
    expect(isCountable('шт', 0.5)).toBe(false);
    expect(isCountable('пог.м', 2)).toBe(false);
    expect(isCountable('шт', 0)).toBe(false);
  });
});
