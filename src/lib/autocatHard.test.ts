// Hard names for the dictionary, synthetic (wave 7 «Раскладка без модели»): dishes and drinks of cafés,
// "X с Y" / "X в тесте" where the filling must not win, Kazakh word forms. `miss: true` marks what the
// dictionary gets wrong today: such a case is expected to fail (it.fails), and once a change fixes it
// the test fails as a reminder to drop the mark. The type is what the app would store for the item.
import { describe, expect, it } from 'vitest';

import { guessItem } from './itemGuess';
import type { ProductType } from './productTypes';

const typeOf = (nameRaw: string) =>
  guessItem({ rules: new Map(), categoryOf: () => undefined, cardTypes: new Map(), storeBin: null, venue: null }, { ntin: null, nameRaw }).type;

type Case = [name: string, type: ProductType | null, miss?: true];

const CASES: Record<string, Case[]> = {
  'the dish, not its filling': [
    ['Ватрушка с творогом', 'bread'],
    ['Сосиска в тесте', 'bread'],
    ['Пирожок с капустой', 'bread'],
    ['Пицца с курицей', 'ready_meal'],
    ['Самса с говядиной', 'ready_meal'],
    ['Сэндвич с курицей', 'ready_meal'],
    ['Чай с лимоном', 'tea'],
    ['Кофе с молоком', 'coffee'],
    ['Молочный шоколад', 'chocolate'],
    ['Блинчики с мясом', 'semis'],
    ['Круассан с ветчиной', 'cakes'],
    ['Йогурт с клубникой', 'fermented'],
    ['Пирог мясной', 'bread'],
    ['Мясо по-тайски', 'ready_meal'],
    ['Мясо по тайски', 'ready_meal'],
    ['Ягодное лукошко с вишней', 'cakes'],
    ['Корзинка ягодная', 'cakes'],
    ['Шұжық-нан (Сосиска в тесте)', 'bread'],
    ['Шоколадты эклер', 'cakes'],
    ['Шоколадный эклер', 'cakes'],
    ['Сметана по-деревенски', 'sour_cream'],
    ['Тұзды карамель қосылған синнабон 170г - Синнабон солёная карамель 170г - ДЕМО', 'cakes'],
    ['Тауық еті мен картоп қос-н расстегай 100 г - Расстегай курица-картофель 100г - ДЕМО', 'bread'],
  ],
  'add-on lines of a café': [
    ['-Без сиропа', null],
    ['+Сироп ванильный', null],
  ],
  'café drinks': [
    ['Латте 0,4', 'coffee'],
    ['Капучино', 'coffee'],
    ['Флэт уайт', 'coffee'],
    ['Раф ванильный', 'coffee'],
    ['Американо', 'coffee'],
    ['Эспрессо', 'coffee'],
    ['Сенча', 'tea'],
    ['Матча латте', 'tea'],
  ],
  'Kazakh word forms': [
    ['АЙРАН 1Л', 'fermented'],
    ['САРЫМСАҚ КГ', 'vegetables'],
    ['ТАУЫҚ ЕТІ КГ', 'poultry'],
    ['СИЫР ЕТІ КГ', 'meat'],
    ['ҚЫЗЫЛ АЛМА КГ', 'fruit'],
    ['ҚАЗАҚСТАН НАНЫ', 'bread'],
    ['BONDUELLE ҚЫЗЫЛ ҮРМЕБҰРШАҚ 425 МЛ', 'legumes'],
    ['АЛМА ШЫРЫНЫ 1Л', 'juice'],
    ['ҚАРА ШАЙ 100 ПАК', 'tea'],
    ['СҮТТІ ШОКОЛАД 90Г', 'chocolate'],
  ],
};

for (const [group, cases] of Object.entries(CASES)) {
  describe(group, () => {
    for (const [name, type, miss] of cases) {
      (miss ? it.fails : it)(`${name} → ${type}`, () => expect(typeOf(name)).toBe(type));
    }
  });
}
