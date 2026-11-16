// Hard names for the dictionary, synthetic (wave 7 «Раскладка без модели»): dishes and drinks of cafés,
// "X с Y" / "X в тесте" where the filling must not win, Kazakh word forms. `miss: true` marks what the
// dictionary gets wrong today: such a case is expected to fail (it.fails), and once a change fixes it
// the test fails as a reminder to drop the mark. The type is what the app would store for the item.
import { describe, expect, it } from 'vitest';

import { guessItem } from './itemGuess';
import type { ProductType } from './productTypes';

const typeOf = (nameRaw: string) =>
  guessItem({ rules: new Map(), categoryOf: () => undefined, cardTypes: new Map(), storeBin: null }, { ntin: null, nameRaw }).type;

type Case = [name: string, type: ProductType, miss?: true];

const CASES: Record<string, Case[]> = {
  'the dish, not its filling': [
    ['Ватрушка с творогом', 'bread', true],
    ['Сосиска в тесте', 'bread', true],
    ['Пирожок с капустой', 'bread', true],
    ['Пицца с курицей', 'ready_meal', true],
    ['Самса с говядиной', 'ready_meal', true],
    ['Сэндвич с курицей', 'ready_meal'],
    ['Чай с лимоном', 'tea', true],
    ['Кофе с молоком', 'coffee', true],
    ['Молочный шоколад', 'chocolate'],
    ['Блинчики с мясом', 'semis'],
    ['Круассан с ветчиной', 'cakes'],
  ],
  'café drinks': [
    ['Латте 0,4', 'coffee'],
    ['Капучино', 'coffee'],
    ['Флэт уайт', 'coffee', true],
    ['Раф ванильный', 'coffee', true],
    ['Американо', 'coffee', true],
    ['Эспрессо', 'coffee', true],
    ['Сенча', 'tea', true],
    ['Матча латте', 'coffee'],
  ],
  'Kazakh word forms': [
    ['АЙРАН 1Л', 'fermented'],
    ['САРЫМСАҚ КГ', 'vegetables'],
    ['ТАУЫҚ ЕТІ КГ', 'poultry'],
    ['СИЫР ЕТІ КГ', 'meat'],
    ['ҚЫЗЫЛ АЛМА КГ', 'fruit'],
    ['ҚАЗАҚСТАН НАНЫ', 'bread'],
    ['BONDUELLE ҚЫЗЫЛ ҮРМЕБҰРШАҚ 425 МЛ', 'legumes', true],
    ['АЛМА ШЫРЫНЫ 1Л', 'juice'],
    ['ҚАРА ШАЙ 100 ПАК', 'tea'],
    ['СҮТТІ ШОКОЛАД 90Г', 'chocolate', true],
  ],
};

for (const [group, cases] of Object.entries(CASES)) {
  describe(group, () => {
    for (const [name, type, miss] of cases) {
      (miss ? it.fails : it)(`${name} → ${type}`, () => expect(typeOf(name)).toBe(type));
    }
  });
}
