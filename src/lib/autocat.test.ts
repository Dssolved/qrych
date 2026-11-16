import { describe, expect, it } from 'vitest';

import small from './__fixtures__/oofd-small.json';
import { guessCategoryKey } from './autocat';

describe('guessCategoryKey', () => {
  it('categorizes the Small receipt', () => {
    const guesses = small.ticket.items.map((i) => [i.commodity.name.split(' - ')[1], guessCategoryKey(i.commodity.name)]);
    expect(guesses).toEqual([
      ['Dirol xxl мятный 19', 'food.sweets'],
      ['Eclipse лес.яго.13,6', 'food.sweets'],
      ['Dirol xxl арбузная19', 'food.sweets'],
      ['Бат.snickers 50,5', 'food.sweets'],
      ['Котл.нежн/пюре/300г', 'cafe.ready'],
      ['Ветчина итал.500г', 'food.meat'],
      ['Пакет small food', 'household.bags'],
    ]);
  });

  it('prefers the most specific keyword', () => {
    expect(guessCategoryKey('Молоко шоколадное 1л')).toBe('food.dairy');
    expect(guessCategoryKey('Сок яблочный 1л')).toBe('food.drinks');
    expect(guessCategoryKey('Шоколад молочный Alpen Gold')).toBe('food.sweets');
    expect(guessCategoryKey('Вода минеральная')).toBe('food.drinks');
  });

  it('knows fast food named in English (WOFD, 2026-11-10)', () => {
    expect(guessCategoryKey('Chicken Sandwich Deluxe Spicy')).toBe('cafe.ready');
    expect(guessCategoryKey('Double Cheese Burger')).toBe('cafe.fastfood');
    expect(guessCategoryKey('Coca Cola Zero 250 ML')).toBe('food.drinks');
  });

  it('recognizes the carrier bag but not tea bags', () => {
    expect(guessCategoryKey('ПАКЕТ-МАЙКА 30Х60')).toBe('household.bags');
    expect(guessCategoryKey('MAGNUM ПАКЕТІ АҚЫЛЫ ЛОГО')).toBe('household.bags');
    expect(guessCategoryKey('Чай Greenfield 25 пакетиков')).toBe('food.tea');
    expect(guessCategoryKey('Сок в пакете 1л')).toBe('food.drinks');
  });

  it('tells spices, pantry and sugar-free snacks from their neighbours', () => {
    expect(guessCategoryKey('Перец черный молотый 50г')).toBe('food.spices');
    expect(guessCategoryKey('Перец болгарский')).toBe('food.vegetables');
    expect(guessCategoryKey('Соль поваренная 1кг')).toBe('food.spices');
    expect(guessCategoryKey('Фасоль красная')).toBe('food.groats');
    expect(guessCategoryKey('Масло подсолнечное 1л')).toBe('food.grocery');
    expect(guessCategoryKey('Масло сливочное 82%')).toBe('food.dairy');
    expect(guessCategoryKey('Батончик протеиновый')).toBe('food.nosugar');
    expect(guessCategoryKey('Шоколад без сахара')).toBe('food.nosugar');
    expect(guessCategoryKey('Скумбрия х/к')).toBe('food.fish');
    expect(guessCategoryKey('Средство для мытья посуды Fairy')).toBe('household.chemicals');
    expect(guessCategoryKey('Фольга 10м')).toBe('household.kitchen');
  });

  it('returns null for unknown items', () => {
    expect(guessCategoryKey('Подставка для часов')).toBeNull();
  });
});
