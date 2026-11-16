import { describe, expect, it } from 'vitest';

import { catalogType, tnvedType } from './catalogType';
import { PRODUCT_TYPES, typeWithin } from './productTypes';
import { DEFAULT_CATEGORIES } from '../db/defaultCategories';

// synthetic cards in the shapes the national catalog returns (DECISIONS «Автокатегории: Нацкаталог и типы товара»)
const card = (c: Partial<Parameters<typeof catalogType>[0]>) => ({ name: null, tnved: null, categories: [], ...c });

describe('catalog type', () => {
  it('the deepest catalog category first', () => {
    expect(catalogType(card({ categories: ['Продукты пищевые/Напитки', 'Молоко/Масло/Сливки/Йогурты/Сыры/Яйца', 'Молоко/Заменитель молока', 'Молоко'], tnved: '0406105000' }))).toBe('milk');
    expect(catalogType(card({ categories: ['Продукты пищевые/Напитки', 'Молочные продукты', 'Кисломолочные продукты', 'Творог'] }))).toBe('cottage_cheese');
    expect(catalogType(card({ categories: ['Продукты пищевые/Напитки', 'Хлебобулочные изделия', 'Печенье/Сухари/Вафли', 'Печенье/Сухари/Вафли'] }))).toBe('cookies');
    expect(catalogType(card({ categories: ['Одежда', 'Сумки и аксессуары', 'Сумки и аксессуары', 'Пакеты (одноразовые)'] }))).toBe('bags');
    // "минеральные воды" one level up must not win over "Соки"
    expect(catalogType(card({ categories: ['Продукты пищевые/Напитки', 'Напитки', 'Напитки безалкогольные, минеральные воды и прочие напитки', 'Соки фруктовые восстановленные'] }))).toBe('juice');
    expect(catalogType(card({ categories: ['Продукты пищевые/Напитки', 'Полуфабрикат, готовые блюда', 'Вторые блюда', 'Вторые блюда готовые к употреблению'], tnved: '2106909808' }))).toBe('ready_meal');
  });

  it('then the customs code, by its longest known prefix', () => {
    expect(tnvedType('0407210000')).toBe('eggs');
    expect(tnvedType('407210000')).toBe('eggs'); // a dropped leading zero
    expect(tnvedType('0703101900')).toBe('vegetables');
    expect(tnvedType('1905909000')).toBe('bread');
    expect(tnvedType('1905310000')).toBe('cookies');
    expect(tnvedType('2009905908')).toBe('juice');
    expect(tnvedType('2202100000')).toBe('soft_drink');
    expect(tnvedType('2103909009')).toBe('sauces');
    expect(tnvedType('1902200000')).toBe('semis');
    expect(tnvedType('1704101000')).toBe('gum');
    expect(tnvedType(null)).toBeNull();
  });

  it('a name of pastry or a dish beats a bakery\'s customs code, other names do not', () => {
    expect(catalogType(card({ name: 'Сосиска в тесте', tnved: '1806905009' }))).toBe('bread');
    expect(catalogType(card({ name: 'Эклер ванильный', tnved: '1806905009' }))).toBe('cakes');
    expect(catalogType(card({ name: 'Эклер шоколадный', tnved: '1806905009' }))).toBe('cakes');
    expect(catalogType(card({ name: 'ФАСОЛЬ ДЕМО КРАСНАЯ 400ГР Ж/Б', tnved: '2005510000' }))).toBe('canned');
    expect(catalogType(card({ name: 'ШОКОЛАД МОЛОЧНЫЙ 90Г', tnved: '1806905009' }))).toBe('chocolate');
  });

  it('then the full name: broad codes and cards without a category', () => {
    // 2106 holds gum and protein bars alike
    expect(catalogType(card({ name: 'РЕЗИНКА ЖЕВАТЕЛЬНАЯ МЯТА 14Г', tnved: '2106909801' }))).toBe('gum');
    expect(catalogType(card({ name: 'ГОВЯДИНА ТУШЕНАЯ В.С 338ГР Ж.Б' }))).toBe('canned_meat');
    expect(catalogType(card({ name: 'ПЕЧЕНЬЕ ОВСЯНОЕ 350ГР' }))).toBe('cookies');
    expect(catalogType(card({ name: 'Изделие 123' }))).toBeNull();
  });
});

describe('product types', () => {
  it('every type goes to a built-in category', () => {
    const keys = new Set(DEFAULT_CATEGORIES.map((c) => c.key));
    for (const [type, category] of Object.entries(PRODUCT_TYPES)) expect(keys.has(category), `${type} → ${category}`).toBe(true);
  });
});

describe('type names', () => {
  it('every type has a name in both languages', async () => {
    const { ru } = await import('../i18n/ru');
    const { en } = await import('../i18n/en');
    for (const type of Object.keys(PRODUCT_TYPES)) {
      expect(ru.ptype[type as keyof typeof ru.ptype], type).toBeTruthy();
      expect(en.ptype[type as keyof typeof en.ptype], type).toBeTruthy();
    }
  });
});

describe('type within a category', () => {
  it('kept only in the same section', () => {
    expect(typeWithin('coffee', 'food.drinks')).toBe('coffee');
    expect(typeWithin('coffee', 'food')).toBe('coffee');
    expect(typeWithin('coffee', 'cafe.fastfood')).toBeNull();
    expect(typeWithin('coffee', null)).toBeNull();
    expect(typeWithin(null, 'food')).toBeNull();
  });
});
