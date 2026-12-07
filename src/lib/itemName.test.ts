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

  it('Magnum Kazakh words: loose produce, a unit with no number, drinks and bars', () => {
    expect(name('2100000000004 САРЫМСАҚ КГ')).toBe('Чеснок');
    expect(name('2100000000005 ҚЫРЫҚҚАБАТ ШТ')).toBe('Капуста');
    expect(name('9000000000006 СУСЫН ТЕСТ ENERGY ҚУАТТАНДЫРҒЫШ 0,25Л')).toBe('Энергетик Тест Energy 0,25 л');
    expect(name('9000000000007 СУСЫН ТЕСТ ГАЗДАЛҒАН 0,5Л')).toBe('Напиток тест газдалған 0,5 л');
    expect(name('4000000000008 ТЕСТ ТВИСТ БАТОНЧИГІ 55ГР')).toBe('Батончик Тест Твист 55 г');
    expect(name('4000000000009 ТЕСТ БАТОНЧИГІ СУПЕРНӘРЛІ 50,5 Г СТИК')).toBe('Батончик Тест супер стик 50,5 г');
    expect(guessCategoryKey('2100000000004 САРЫМСАҚ КГ')).toBe(guessCategoryKey('Чеснок'));
    expect(guessCategoryKey('СУСЫН ТЕСТ ҚУАТТАНДЫРҒЫШ')).toBe(guessCategoryKey('Энергетик'));
    // «батончигі» is a bar, not «батон» bread
    expect(guessCategoryKey('ТЕСТ ТВИСТ БАТОНЧИГІ 55ГР')).toBe(guessCategoryKey('Шоколад'));
  });

  it('Astore shape: caps, Latin brand in title case, unit tail and bag sizes dropped', () => {
    expect(name('НАПИТОК ГАЗИРОВАННЫЙ COCA-COLA 0,5Л ПЭТ (шт)')).toBe('Напиток газированный Coca-Cola 0,5 л');
    expect(name('ЖЕВ.РЕЗ. ORBIT МЯТА 13,6ГР (шт)')).toBe('Жевательная резинка Orbit мята 13,6 г');
    expect(name('Пакет Магазин 300*2*70*500*15 (шт)')).toBe('Пакет Магазин');
  });

  it('Small shape: the short Russian part, cashier abbreviations spelled out, the brand written as a name', () => {
    expect(name('Сұлы печеньесі 300гр - Печ.сахарное 300 - БРЕНД')).toBe('Печенье сахарное 300 г');
    expect(name('Жұмыртқа 10 дана - Яйцо отборное c-1 10ш - ОТБОРНОЕ')).toBe('Яйцо Отборное С1 10 шт');
    expect(name('Сиыр еті - Говядина 400 в/с - ФЕРМА')).toBe('Говядина 400 высший сорт');
    expect(name('Дәмдеуіш - Припр 30 для плова - KNORR')).toBe('Приправа 30 для плова');
    expect(name('Сәбіз 1-сұрып - Морковь 1сорт - .')).toBe('Морковь 1 сорт');
  });

  it('Small short names: glued sizes, abbreviations, units from the Kazakh part, size at the end', () => {
    expect(name('Француз нан 250 г - Хлеб пшеничный250 - SMALL')).toBe('Хлеб пшеничный 250 г');
    expect(name('Тест майонезі 200г - Майонез сметан.200гр - ТЕСТ')).toBe('Майонез сметанный 200 г');
    expect(name('Тест макарондары 450гр - Макар.450 рожки - ТЕСТ')).toBe('Макароны рожки 450 г');
    expect(name('Тест печеньесі 300гр - Печ.сахарное 300 - ТЕСТ')).toBe('Печенье сахарное 300 г');
    expect(name('Тест майы 200гр - Масло кл. 82,5% 200г - ТЕСТ')).toBe('Масло классическое 82,5% 200 г');
    expect(name('Қуырылған лағман 400 г - Лагман жар говяж400г - SMALL')).toBe('Лагман жареный говяж 400 г');
    expect(name('Тауық пен картоп пирожок 90 г - Пирожок куркар90 - SMALL')).toBe('Пирожок с курицей и картофелем 90 г');
    expect(name('Синнабон 150г - Синн/сол./карам.150г - SMALL')).toBe('Синнабон солёная карамель 150 г');
    // no size in the Kazakh part: the number stays bare
    expect(name('Сіркесу 9% - Уксус столовый 9%500 - ТЕСТ')).toBe('Уксус столовый 9% 500');
    // short marks with a slash are not words
    expect(name('Сиыр еті - Говядина 400 в/с - ФЕРМА')).toBe('Говядина 400 высший сорт');
  });

  it('a brand the till cut short is written out', () => {
    expect(name('4870000000012 Сүзбе Presid 9%200гр')).toBe('Творог President 9% 200 г');
  });

  it('juice by the Kazakh part when the short name gives only the flavors', () => {
    expect(name('Тест шырыны 1л алма-алмұрт - Яблоко-груша 1л - ТЕСТ')).toBe('Сок яблоко-груша 1 л');
    expect(name('Тест шырыны 1л - Нектар персик 1л - ТЕСТ')).toBe('Нектар персик 1 л');
  });

  it('leaves a plain name alone', () => {
    expect(name('Батон нарезной 300 г')).toBe('Батон нарезной 300 г');
    expect(name('Бананы')).toBe('Бананы');
  });

  it('a brand with no letter is no brand', () => {
    expect(splitItemName('Пияз - Лук - .')).toEqual({ name: 'Лук', brand: null, kazakh: 'Пияз' });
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

describe('the Magnum bag (wave 14)', () => {
  it('reads in Russian without a catalog card', () => {
    expect(cleanItemName('ДЕМО ПАКЕТІ АҚЫЛЫ ЛОГО').name).toBe('Демо пакет платный с логотипом');
  });
});
