import { describe, expect, it } from 'vitest';

import { shortStoreName, suggestStores } from './stores';

const TAXI = 1;
const FOOD = 2;

const uses = [
  { name: 'Magnum', categoryId: FOOD, count: 20, last: '2026-11-01' },
  { name: 'Small', categoryId: FOOD, count: 8, last: '2026-11-02' },
  { name: 'Яндекс Go', categoryId: TAXI, count: 5, last: '2026-10-30' },
  { name: 'inDrive', categoryId: TAXI, count: 2, last: '2026-11-02' },
  { name: 'Magnum', categoryId: TAXI, count: 1, last: '2026-09-01' },
];

describe('where suggestions', () => {
  it('places of the picked category come first', () => {
    expect(suggestStores(uses, { query: '', categoryId: TAXI, limit: 3 })).toEqual(['Яндекс Go', 'inDrive', 'Magnum']);
  });

  it('without a category: by how often', () => {
    expect(suggestStores(uses, { query: '', categoryId: null, limit: 2 })).toEqual(['Magnum', 'Small']);
  });

  it('a query filters, an exact match is not suggested again', () => {
    expect(suggestStores(uses, { query: 'ma', categoryId: TAXI, limit: 5 })).toEqual(['Magnum', 'Small'].filter((n) => n.toLowerCase().includes('ma')));
    expect(suggestStores(uses, { query: 'Magnum', categoryId: null, limit: 5 })).toEqual([]);
  });
});

describe('shortStoreName', () => {
  it('takes the quoted name, drops the legal form, keeps a name given by hand', () => {
    expect(shortStoreName('"ТЕСТ МАРКЕТ" ЖАУАПКЕРШІЛІГІ ШЕКТЕУЛІ СЕРІКТЕСТІГІНІҢ №1 ФИЛИАЛЫ')).toBe('ТЕСТ МАРКЕТ');
    expect(shortStoreName('ТОО "QSR"')).toBe('QSR');
    expect(shortStoreName('ТОО «Пример»')).toBe('Пример');
    expect(shortStoreName('ИП Иванов')).toBe('Иванов');
    expect(shortStoreName('Burger King')).toBe('Burger King');
  });
});
