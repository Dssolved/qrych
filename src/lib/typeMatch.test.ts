import { describe, expect, it } from 'vitest';

import { ru } from '../i18n/ru';
import type { ProductType } from './productTypes';
import { nameStems, similarTypes } from './typeMatch';

const NAMES = Object.entries(ru.ptype) as [ProductType, string][];
const similar = (name: string) => similarTypes(name, NAMES);

describe('types with a name like the category', () => {
  it('stems: small words dropped, «ё» as «е»', () => {
    expect(nameStems('Для бара')).toEqual(['бар']);
    expect(nameStems('Чай и кофе')).toEqual(['чай', 'коф']);
    expect(nameStems('Тушёнка')).toEqual(['тушен']);
  });

  it('finds the types a name speaks of', () => {
    expect(similar('Алкоголь')).toEqual(expect.arrayContaining(['spirits', 'alcohol']));
    expect(similar('Пиво')).toEqual(['beer']);
    expect(similar('Кофе')).toEqual(expect.arrayContaining(['coffee', 'coffee_drink']));
    expect(similar('Подгузники')).toEqual(['diapers']);
  });

  it('a name about something else finds nothing', () => {
    expect(similar('Для бара')).toEqual([]);
    expect(similar('Отпуск')).toEqual([]);
    expect(similar('')).toEqual([]);
  });
});
