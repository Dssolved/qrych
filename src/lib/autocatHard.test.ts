// Hard names for the dictionary, synthetic (wave 7 «Раскладка без модели»): dishes and drinks of cafés,
// "X с Y" / "X в тесте" where the filling must not win, Kazakh word forms. `miss: true` marks what the
// dictionary gets wrong today: such a case is expected to fail (it.fails), and once a change fixes it
// the test fails as a reminder to drop the mark. The type is what the app would store for the item.
import { describe, expect, it } from 'vitest';

import { guessItem } from './itemGuess';
import type { ProductType } from './productTypes';

const typeOf = (nameRaw: string) =>
  guessItem({ rules: new Map(), categoryOf: () => undefined, cardTypes: new Map(), storeBin: null, taught: [] }, { ntin: null, nameRaw }).type;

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
    ['Латте 0,4', 'coffee_drink'],
    ['Капучино', 'coffee_drink'],
    ['Флэт уайт', 'coffee_drink'],
    ['Раф ванильный', 'coffee_drink'],
    ['Американо', 'coffee_drink'],
    ['Эспрессо', 'coffee_drink'],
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
  // the finer types of template v3 (2026-12-04), names as the catalog cards write them
  'template v3 types': [
    ['Пиво светлое пастеризованное 0,5л', 'beer'],
    ['Вино Кабир красное сухое 0,75', 'wine'],
    ['Сидр фруктовый полусладкий 0,5', 'wine'],
    ['Водка особая 40% 0,5л', 'spirits'],
    ['Коньяк Astana 0.5', 'spirits'],
    ['Капучино 3в1 18г', 'coffee'],
    ['Кофе Jacobs Monarch молотый 230г', 'coffee'],
    ['Перец черный молотый 50г', 'spices'],
    ['Протеиновый батончик Mars 50г', 'protein'],
    ['Protein Bar Cybermass', 'protein'],
    ['Протеин сывороточный 900г', 'sport_nutrition'],
    ['Креатин моногидрат 300г', 'sport_nutrition'],
    ['Пюре детское Чернослив 100г', 'baby_food'],
    ['Смесь детская молочная NAN 1', 'baby_food'],
    ['Подгузники детские 4 размер', 'diapers'],
    ['Корм для кошек с курицей 85г', 'pet_food'],
    ['Наполнитель для кошачьего туалета 5л', 'pet_goods'],
    // a pastry filling is not for a cat's tray
    ['Наполнитель манго 65%', 'fruit'],
    ['Тетрадь 48л клетка', 'stationery'],
    ['Ручка шариковая синяя', 'stationery'],
    ['Отвертка крестовая PH2', 'tools'],
    ['Бензин АИ-95', 'fuel'],
    ['Масло моторное 5W30 4л', 'car_goods'],
    ['Масло подсолнечное 1л', 'oil'],
  ],
};

for (const [group, cases] of Object.entries(CASES)) {
  describe(group, () => {
    for (const [name, type, miss] of cases) {
      (miss ? it.fails : it)(`${name} → ${type}`, () => expect(typeOf(name)).toBe(type));
    }
  });
}
