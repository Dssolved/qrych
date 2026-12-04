// «Похожие из истории» on synthetic names: what counts as the same product, and what must not.
import { describe, expect, it } from 'vitest';

import { buildGuessContext, guessItem } from './itemGuess';
import { findSimilar, nameWords } from './similar';

const CATEGORIES = [
  { id: 1, key: 'food', parentId: null },
  { id: 2, key: 'food.tea', parentId: 1 },
  { id: 3, key: 'food.vegetables', parentId: 1 },
  { id: 4, key: 'cafe', parentId: null },
  { id: 5, key: 'cafe.restaurants', parentId: 4 },
  { id: 6, key: 'cafe.ready', parentId: 4 },
  { id: 7, key: 'gifts', parentId: null },
].map((c) => ({ ...c, archived: false, deleted: false }));

/** The person taught these names (a product rule each) and nothing else. */
const context = (taught: [name: string, categoryId: number][], products: { ntin: string; type: 'coffee'; status: string }[] = []) =>
  buildGuessContext({
    categories: CATEGORIES,
    rules: taught.map(([name, categoryId]) => ({ key: `name:${name.toLowerCase()}`, categoryId })),
    products,
    storeBin: null,
    taughtLines: taught.map(([nameRaw]) => ({ ntin: null, nameRaw })),
  });
const guess = (ctx: ReturnType<typeof context>, nameRaw: string, ntin: string | null = null) => guessItem(ctx, { ntin, nameRaw });

describe('the words of a name', () => {
  it('drop sizes, units, numbers and small words, keep stems', () => {
    expect(nameWords('Капучино 0,4 л')).toEqual(nameWords('Капучино 0,3 л'));
    expect(nameWords('Боул с лососем 350 г')).toEqual(new Set(['боул', 'лосос']));
    expect(nameWords('Боул с лососем')).toEqual(nameWords('Боул лосось'));
    expect(nameWords('Сэндвич с курицей')).toEqual(nameWords('Сэндвича курица'));
  });
});

describe('a taught product inside the name', () => {
  it('another size of the same: above the dictionary', () => {
    const ctx = context([['Капучино 0,3', 5]]);
    expect(guess(ctx, 'Капучино 0,4')).toMatchObject({ categoryId: 5, categorySource: 'similar', type: 'coffee_drink' });
  });

  it('two taught words and more: above the dictionary', () => {
    const ctx = context([['Салат Цезарь', 6]]);
    expect(guess(ctx, 'Салат Цезарь с курицей')).toMatchObject({ categoryId: 6, categorySource: 'similar' });
  });

  it('one taught word: only for a name the dictionary does not know', () => {
    const ctx = context([['Том ям', 5], ['Капучино', 5]]);
    expect(guess(ctx, 'Том ям с креветками')).toMatchObject({ categoryId: 5, categorySource: 'similar' });
    const one = context([['Боул', 5]]);
    expect(guess(one, 'Боул овощной')).toMatchObject({ categoryId: 5, categorySource: 'similar' });
    // the dictionary knows tea: a taught one-word «Капучино» does not reach «Капучино-чай»… nor any tea
    expect(guess(context([['Салат', 6]]), 'Салат из свежих овощей').categoryId).toBe(3);
  });

  it('not the other way round: a shorter name does not take a longer taught one', () => {
    expect(guess(context([['Салат Цезарь с курицей', 6]]), 'Салат').categoryId).toBe(3);
    expect(guess(context([['Сенча Сенпай', 5]]), 'Сенпай').categoryId).toBeNull();
  });

  it('taught products that disagree give nothing: the dictionary decides as without them', () => {
    const ctx = context([['Боул лосось', 5], ['Боул курица', 7]]);
    expect(guess(ctx, 'Боул лосось курица').categorySource).not.toBe('similar');
    expect(guess(context([['Боул лосось', 5], ['Боул тунец', 7]]), 'Боул').categoryId).toBeNull();
  });

  it('never above the catalog, and an unknown name with nothing taught stays without a category', () => {
    const ctx = context([['Капучино 0,3', 5]], [{ ntin: '0000000000001', type: 'coffee', status: 'found' }]);
    expect(guess(ctx, 'Капучино 0,4 в банке', '0000000000001')).toMatchObject({ categoryId: 2, categorySource: 'catalog' });
    expect(guess(context([]), 'Бенедикт')).toMatchObject({ categoryId: null });
  });

  it('a taught name is not its own similar', () => {
    expect(findSimilar(nameWords('Том ям'), ['name:том ям'], [{ words: nameWords('Том ям'), categoryId: 5, keys: ['name:том ям'] }])).toBeNull();
  });
});

describe('a type with no category of its own (docs/CATEGORIES.md, rule 2)', () => {
  it('goes to its section, else to «Другое», else nowhere', () => {
    const with_ = (cats: { id: number; key: string; parentId: number | null; deleted?: boolean }[]) =>
      buildGuessContext({ categories: cats.map((c) => ({ archived: false, deleted: false, ...c })), rules: [], products: [], storeBin: null });
    const kids = with_([{ id: 1, key: 'kids', parentId: null }, { id: 9, key: 'other', parentId: null }]);
    expect(guess(kids, 'Подгузники детские')).toMatchObject({ categoryId: 1, type: 'diapers' });
    const noKids = with_([{ id: 1, key: 'kids', parentId: null, deleted: true }, { id: 9, key: 'other', parentId: null }]);
    expect(guess(noKids, 'Подгузники детские')).toMatchObject({ categoryId: 9, type: 'diapers' });
    expect(guess(with_([]), 'Подгузники детские')).toMatchObject({ categoryId: null, type: 'diapers' });
  });
});
