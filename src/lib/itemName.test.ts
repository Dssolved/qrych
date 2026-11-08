import { describe, expect, it } from 'vitest';

import { guessCategoryKey } from './autocat';
import { cleanItemName, splitItemName } from './itemName';

// synthetic lines in the shapes real receipts have (SOURCES.md): no real purchases here
const name = (raw: string) => cleanItemName(raw).name;

describe('item names', () => {
  it('Magnum shape: barcode, caps, Kazakh head word moved in front of the brand, packaging dropped', () => {
    expect(name('4870000000001 ЛАСКА СҮТІ 2,5% 1Л ТТ/Б')).toBe('Молоко Ласка 2,5% 1 л');
    expect(name('4600000000002 ВЕСЁЛЫЙ САД ШЫРЫН АЛМА ШИЕ 0,95Л TGA')).toBe('Сок Весёлый Сад яблоко-вишня 0,95 л');
    expect(name('4870000000003 Сүзбе Danone 9%180гр')).toBe('Творог Danone 9% 180 г');
  });

  it('Astore shape: caps, Latin brand in title case, unit tail and bag sizes dropped', () => {
    expect(name('НАПИТОК ГАЗИРОВАННЫЙ COCA-COLA 0,5Л ПЭТ (шт)')).toBe('Напиток газированный Coca-Cola 0,5 л');
    expect(name('ЖЕВ.РЕЗ. ORBIT МЯТА 13,6ГР (шт)')).toBe('Жевательная резинка Orbit мята 13,6 г');
    expect(name('Пакет Магазин 300*2*70*500*15 (шт)')).toBe('Пакет Магазин');
  });

  it('Small shape: the short Russian part, cashier abbreviations spelled out, the brand written as a name', () => {
    expect(name('Сұлы печеньесі 300гр - Печ.сахарное 300 - БРЕНД')).toBe('Печенье сахарное 300');
    expect(name('Жұмыртқа 10 дана - Яйцо отборное c-1 10ш - ОТБОРНОЕ')).toBe('Яйцо Отборное С1 10 шт');
    expect(name('Сиыр еті - Говядина 400 в/с - ФЕРМА')).toBe('Говядина 400 высший сорт');
    expect(name('Дәмдеуіш - Припр 30 для плова - KNORR')).toBe('Приправа 30 для плова');
    expect(name('Сәбіз 1-сұрып - Морковь 1сорт - .')).toBe('Морковь 1 сорт');
  });

  it('leaves a plain name alone', () => {
    expect(name('Батон нарезной 300 г')).toBe('Батон нарезной 300 г');
    expect(name('Бананы')).toBe('Бананы');
  });

  it('a brand with no letter is no brand', () => {
    expect(splitItemName('Пияз - Лук - .')).toEqual({ name: 'Лук', brand: null });
    expect(cleanItemName('Пияз - Лук - .').brand).toBeNull();
  });

  it('the dictionary reads the cleaned name too, and iced tea is a drink, not fruit', () => {
    const raw = '4600000000004 САДЫ ШЫРЫН АЛМА 1Л TGA';
    expect(guessCategoryKey(`${raw} ${name(raw)}`)).toBe('food.drinks');
    expect(guessCategoryKey('ЧАЙ ХОЛОДНЫЙ ЛИМОН-АНАНАС 1Л ПЭТ')).toBe('food.drinks');
    expect(guessCategoryKey('4870000000005 Сүзбе 5% 200гр')).toBe('food.dairy');
    expect(guessCategoryKey('Замена аккумулятора на смартфоне')).toBe('things.electronics');
    expect(guessCategoryKey('Детали, использованные при ремонте устройства')).toBe('things.electronics');
  });
});
