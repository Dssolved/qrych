import { describe, expect, it } from 'vitest';

import { amountOf, buildIndex, highlights, NO_FILTERS, search, type SearchRow, sortOperations, suggest, wordsOf } from './search';

// synthetic history: a supermarket receipt, a café receipt, a manual taxi, a salary, a refund
let nextItem = 1;
const row = (r: Partial<SearchRow> & Pick<SearchRow, 'transactionId' | 'name' | 'sum'>): SearchRow => ({
  itemId: nextItem++,
  kind: 'expense',
  source: 'qr',
  occurredAt: '2026-11-10T12:00:00',
  storeName: null,
  note: null,
  counterparty: null,
  nameRaw: null,
  ntin: null,
  categoryId: null,
  tags: null,
  quantity: 1,
  unit: null,
  price: r.sum,
  total: r.sum,
  ...r,
});

const CATS: Record<number, string> = { 1: 'Молочное', 2: 'Хлеб и выпечка', 3: 'Напитки', 4: 'Такси', 5: 'Зарплата', 6: 'Сладкое' };
const name = (id: number | null) => (id == null ? '' : CATS[id]);

const rows: SearchRow[] = [
  // newest first, as db/search.ts gives them
  row({ transactionId: 5, kind: 'income', source: 'manual', occurredAt: '2026-11-15T09:00:00', name: 'Зарплата', categoryId: 5, counterparty: 'ТОО Работа', sum: 50_000_000, total: 50_000_000 }),
  row({ transactionId: 4, source: 'manual', occurredAt: '2026-11-14T20:00:00', name: 'Такси', categoryId: 4, note: 'домой', tags: ['будни'], sum: 150_000, total: 150_000 }),
  row({ transactionId: 3, occurredAt: '2026-11-12T08:30:00', storeName: 'Кофейня Демо', name: 'Флэт уайт', categoryId: 3, sum: 180_000, total: 245_000 }),
  row({ transactionId: 3, occurredAt: '2026-11-12T08:30:00', storeName: 'Кофейня Демо', name: 'Шоколадный эклер', categoryId: 6, sum: 65_000, total: 245_000 }),
  row({ transactionId: 2, occurredAt: '2026-10-20T18:00:00', storeName: 'Small', name: 'Молоко 2,5% 1 л', nameRaw: 'Сүт 2,5% 1л', ntin: '111', categoryId: 1, sum: 52_000, total: 974_300 }),
  row({ transactionId: 2, occurredAt: '2026-10-20T18:00:00', storeName: 'Small', name: 'Батон нарезной', categoryId: 2, tags: ['будни'], sum: 24_000, total: 974_300 }),
  row({ transactionId: 2, occurredAt: '2026-10-20T18:00:00', storeName: 'Small', name: 'Сок яблочный', categoryId: 3, sum: 898_300, total: 974_300 }),
  row({ transactionId: 1, occurredAt: '2026-10-01T10:00:00', storeName: 'Small', name: 'Молоко 2,5% 1 л', ntin: '111', categoryId: 1, sum: 56_000, total: 56_000 }),
  // money given back for a purchase: a minus-expense
  row({ transactionId: 6, occurredAt: '2026-10-21T10:00:00', storeName: 'Small', name: 'Сок яблочный', categoryId: 3, sum: -898_300, total: -898_300 }),
];
const index = buildIndex(rows, name);
const ids = (q: string, f = NO_FILTERS) => search(index, q, f).operations.map((op) => op.transactionId).sort();

describe('words and amounts', () => {
  it('lower case, «ё» as «е», split on anything not a letter or digit', () => {
    expect(wordsOf('Ёлка «Зелёная» 2,5%')).toEqual(['елка', 'зеленая', '2', '5']);
  });
  it('an amount is digits with spaces between thousands and up to two decimals', () => {
    expect(amountOf('12 000')).toBe(1_200_000);
    expect(amountOf('12000')).toBe(1_200_000);
    expect(amountOf('1500,5')).toBe(150_050);
    expect(amountOf('520 ₸')).toBe(52_000);
    expect(amountOf('2,5%')).toBeNull();
    expect(amountOf('молоко')).toBeNull();
  });
});

describe('search', () => {
  it('a word found in a line counts the line, not the receipt', () => {
    const r = search(index, 'молоко', NO_FILTERS);
    expect(r.operations.map((op) => op.transactionId)).toEqual([2, 1]);
    const small = r.operations.find((op) => op.transactionId === 2)!;
    expect(small.sum).toBe(52_000);
    expect(small.items.map((i) => i.name)).toEqual(['Молоко 2,5% 1 л']);
    expect(small.byItem).toBe(true);
    expect(r.expense).toBe(52_000 + 56_000);
  });

  it('by the start of a word: «сок» is juice, not «сосиска»; any case; the receipt\'s own Kazakh name too', () => {
    expect(ids('СОК')).toEqual([2, 6]);
    expect(ids('сүт')).toEqual([2]);
    expect(ids('олоко')).toEqual([]);
  });

  it('a store finds its whole receipts, not as found by a line', () => {
    const r = search(index, 'small', NO_FILTERS);
    expect(r.operations.map((op) => op.transactionId).sort()).toEqual([1, 2, 6]);
    expect(r.operations.find((op) => op.transactionId === 2)!.sum).toBe(974_300);
    expect(r.operations.every((op) => !op.byItem)).toBe(true);
  });

  it('every word has to be found: a store and a product together', () => {
    expect(ids('small молоко')).toEqual([1, 2]);
    expect(ids('кофейня молоко')).toEqual([]);
  });

  it('a note, who sent the money, a category name and a tag are found too', () => {
    expect(ids('домой')).toEqual([4]);
    expect(ids('работа')).toEqual([5]);
    expect(ids('такси')).toEqual([4]);
    expect(ids('будни')).toEqual([2, 4]);
  });

  it('an amount finds an operation of that total or a line of that sum', () => {
    expect(ids('1500')).toEqual([4]);
    expect(ids('520')).toEqual([2]);
    expect(ids('9 743')).toEqual([2]);
  });

  it('filters: inside one — any of it, between them — all of them', () => {
    expect(ids('', { ...NO_FILTERS, categories: [1, 2] })).toEqual([1, 2]);
    expect(ids('', { ...NO_FILTERS, categories: [1], places: ['Small'] })).toEqual([1, 2]);
    expect(ids('', { ...NO_FILTERS, tags: ['будни'], places: ['Small'] })).toEqual([2]);
    expect(ids('', { ...NO_FILTERS, kind: 'income' })).toEqual([5]);
    expect(ids('', { ...NO_FILTERS, period: { start: '2026-11-01', end: '2026-12-01' } })).toEqual([3, 4, 5]);
  });

  it('the amount bounds go by what was found in an operation', () => {
    // the Small receipt is 9 743 ₸, but its milk is 520 ₸
    expect(ids('молоко', { ...NO_FILTERS, max: 53_000 })).toEqual([2]);
    expect(ids('', { ...NO_FILTERS, min: 100_000, max: 200_000 })).toEqual([4]);
  });

  it('a refund is a minus-expense: it takes its purchase back in the total', () => {
    const r = search(index, 'сок', NO_FILTERS);
    expect(r.expense).toBe(0);
  });

  it('no text and no filters: everything', () => {
    expect(ids('')).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('sorting', () => {
  it('newest first, or the biggest found sum first', () => {
    const ops = search(index, 'молоко', NO_FILTERS).operations;
    expect(sortOperations(ops, 'date').map((op) => op.transactionId)).toEqual([2, 1]);
    expect(sortOperations(ops, 'sum').map((op) => op.transactionId)).toEqual([1, 2]);
  });
});

describe('suggestions', () => {
  const sugg = (q: string, chosen = NO_FILTERS) => suggest(index, q, (id) => CATS[id], chosen);

  it('categories, places, tags and products whose words the query starts', () => {
    expect(sugg('мол')).toEqual([
      { kind: 'category', id: 1, count: 2 },
      { kind: 'product', key: '111', name: 'Молоко 2,5% 1 л', categoryId: 1, count: 2 },
    ]);
    expect(sugg('sm')).toEqual([{ kind: 'place', value: 'Small', count: 3 }]);
    expect(sugg('буд')).toEqual([{ kind: 'tag', value: 'будни', count: 2 }]);
  });

  it('what is already a filter is not suggested again; an amount suggests nothing', () => {
    expect(sugg('sm', { ...NO_FILTERS, places: ['Small'] })).toEqual([]);
    expect(sugg('1500')).toEqual([]);
  });

  it('a product outside the chosen categories is not suggested', () => {
    expect(sugg('мол', { ...NO_FILTERS, categories: [3] }).map((sg) => sg.kind)).toEqual(['category']);
    expect(sugg('мол', { ...NO_FILTERS, categories: [1] }).map((sg) => sg.kind)).toEqual(['product']);
  });
});

describe('highlights', () => {
  it('marks where the query words begin, case and «ё» aside', () => {
    expect(highlights('Молоко 2,5% 1 л', 'мол')).toEqual([[0, 3]]);
    expect(highlights('Зелёный чай', 'зеле чай')).toEqual([[0, 4], [8, 11]]);
    expect(highlights('Батон', 'мол')).toEqual([]);
  });
});
