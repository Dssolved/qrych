import { describe, expect, it, vi } from 'vitest';

import { isDue, NktUnavailable, parseSearch, retryAfterMs } from './nkt';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

// synthetic answers in the shape of the catalog's public search
const answer = (items: unknown[]) => ({ attributes: {}, categories: [], items });

describe('national catalog answer', () => {
  it('reads the card of exactly this NTIN', () => {
    const json = answer([
      { ntin: '0200000000099', nameRu: 'Другой товар' },
      {
        ntin: '0200000000001',
        nameRu: 'Молоко  пастеризованное 2,5%, 1 л.',
        categoryNameRuL1: 'Продукты пищевые/Напитки',
        categoryNameRuL2: 'Молоко/Масло/Сливки/Йогурты/Сыры/Яйца',
        categoryNameRuL3: 'Молоко',
        categoryNameRuL4: 'Молоко',
        attributes: [{ code: 'country', value: 'KZ' }, { code: 'tnved', value: '0401201109' }],
      },
    ]);
    expect(parseSearch(json, '0200000000001')).toEqual({
      name: 'Молоко пастеризованное 2,5%, 1 л.',
      tnved: '0401201109',
      categories: ['Продукты пищевые/Напитки', 'Молоко/Масло/Сливки/Йогурты/Сыры/Яйца', 'Молоко'],
    });
  });

  it('drops "Без ОКТРУ" and missing parts', () => {
    const json = answer([{ ntin: '0200000000002', shortNameRu: 'ЧАЙ ХОЛОДНЫЙ', categoryNameRuL1: 'Без ОКТРУ', categoryNameRuL2: 'Без ОКТРУ', attributes: null }]);
    expect(parseSearch(json, '0200000000002')).toEqual({ name: 'ЧАЙ ХОЛОДНЫЙ', tnved: null, categories: [] });
  });

  it('no such product is null, an unknown shape is "unavailable"', () => {
    expect(parseSearch(answer([{ ntin: '0200000000003' }]), '0200000000004')).toBeNull();
    expect(() => parseSearch({ error: 'x' }, '0200000000004')).toThrow(NktUnavailable);
    expect(() => parseSearch(null, '0200000000004')).toThrow(NktUnavailable);
  });
});

describe('when to ask again', () => {
  const now = new Date(2026, 10, 8, 12, 0);
  it('a new product now, a found one never', () => {
    expect(isDue(undefined, now)).toBe(true);
    expect(isDue({ status: 'found', attempts: 0, checkedAt: '2026-01-01T00:00:00' }, now)).toBe(false);
  });

  it('a failed ask after a pause that grows, at most a day', () => {
    expect(retryAfterMs(1)).toBe(2 * 60_000);
    expect(retryAfterMs(3)).toBe(8 * 60_000);
    expect(retryAfterMs(20)).toBe(24 * 60 * 60_000);
    expect(isDue({ status: 'error', attempts: 1, checkedAt: '2026-11-08T11:59:00' }, now)).toBe(false);
    expect(isDue({ status: 'error', attempts: 1, checkedAt: '2026-11-08T11:58:00' }, now)).toBe(true);
  });

  it('a product the catalog does not have, in a month', () => {
    expect(isDue({ status: 'missing', attempts: 0, checkedAt: '2026-10-20T12:00:00' }, now)).toBe(false);
    expect(isDue({ status: 'missing', attempts: 0, checkedAt: '2026-10-08T12:00:00' }, now)).toBe(true);
  });
});
