// What a place is, by its receipts, and where its lines go (wave 7, step «Вид заведения»). Synthetic.
import { describe, expect, it } from 'vitest';

import { buildGuessContext, guessItem, venueOf } from './itemGuess';

const CATEGORIES = [
  { id: 1, key: 'food', parentId: null },
  { id: 2, key: 'food.drinks', parentId: 1 },
  { id: 3, key: 'food.bread', parentId: 1 },
  { id: 4, key: 'cafe', parentId: null },
  { id: 5, key: 'cafe.restaurants', parentId: 4 },
  { id: 6, key: 'cafe.fastfood', parentId: 4 },
  { id: 7, key: 'household', parentId: null },
  { id: 8, key: 'household.bags', parentId: 7 },
  { id: 9, key: 'food.dairy', parentId: 1 },
].map((c) => ({ ...c, archived: false, deleted: false }));

const lines = (...names: string[]) => names.map((nameRaw) => ({ ntin: null, nameRaw }));
const context = (storeLines: { ntin: string | null; nameRaw: string | null; markup?: boolean }[], rules: { key: string; categoryId: number }[] = []) =>
  buildGuessContext({ categories: CATEGORIES, rules, products: [], storeBin: '000000000001', storeLines });

describe('what a place is', () => {
  it('a coffee shop: no codes, drinks and pastry', () => {
    expect(context(lines('Флэт уайт 0,2', 'Капучино', 'Круассан', 'молоко коровье 0,2')).venue).toBe('cafe');
  });

  it('fast food: a burger among the lines', () => {
    expect(context(lines('Номад Воппер', 'Coca Cola Zero 250 ML')).venue).toBe('fastfood');
  });

  it('a service markup alone tells a café', () => {
    expect(context([{ ntin: null, nameRaw: 'Мясо Демо', markup: true }]).venue).toBe('cafe');
  });

  it('a shop: codes on most lines, or none of a café\'s lines', () => {
    expect(context([...lines('Багет'), { ntin: '0000000000001', nameRaw: 'Молоко 1л' }, { ntin: '0000000000002', nameRaw: 'Сок 1л' }]).venue).toBeNull();
    expect(context(lines('Помидоры кг', 'Огурцы кг', 'Лук кг')).venue).toBeNull();
    expect(context(lines('Замена аккумулятора на телефоне')).venue).toBeNull();
    expect(venueOf([])).toBeNull();
  });
});

describe('a café\'s lines', () => {
  const cafe = context(lines('Флэт уайт 0,2', 'Капучино', 'Круассан'));

  it('food, drinks, add-ons and the unknown go to «Еда вне дома»', () => {
    for (const nameRaw of ['Флэт уайт 0,2', 'молоко коровье 0,2', 'Ватрушка с творогом', '-Без сиропа', 'Сенча Демо']) {
      expect(guessItem(cafe, { ntin: null, nameRaw })).toMatchObject({ categoryId: 5, categorySource: 'store' });
    }
  });

  it('a bag keeps its own category', () => {
    expect(guessItem(cafe, { ntin: null, nameRaw: 'Пакет майка' }).categoryId).toBe(8);
  });

  it('fast food goes to «Фастфуд»', () => {
    expect(guessItem(context(lines('Номад Воппер', 'Coca Cola Zero 250 ML')), { ntin: null, nameRaw: 'Coca Cola Zero 250 ML' }).categoryId).toBe(6);
  });

  it('the person\'s store rule and product rule come first', () => {
    const ruled = context(lines('Флэт уайт 0,2', 'Капучино'), [
      { key: 'bin:000000000001', categoryId: 2 },
      { key: 'name:капучино', categoryId: 9 },
    ]);
    expect(guessItem(ruled, { ntin: null, nameRaw: 'Флэт уайт 0,2' }).categoryId).toBe(2);
    expect(guessItem(ruled, { ntin: null, nameRaw: 'Капучино' }).categoryId).toBe(9);
  });

  it('the same coffee in a shop stays a drink', () => {
    const shop = context([{ ntin: '0000000000001', nameRaw: 'Кофе молотый 250г' }, { ntin: '0000000000002', nameRaw: 'Молоко 1л' }]);
    expect(guessItem(shop, { ntin: null, nameRaw: 'Кофе молотый 250г' }).categoryId).toBe(2);
  });
});
