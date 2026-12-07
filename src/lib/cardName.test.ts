import { describe, expect, it } from 'vitest';

import { isKazakhName, nameFromCard } from './cardName';

// synthetic lines and cards in the shapes Magnum and the national catalog give (wave 14)
describe('Russian name from the catalog card', () => {
  it('takes the product words from the card and the size from the receipt', () => {
    expect(nameFromCard('Демобренд қызыл үрмебұршақ т/қ 425 мл', 'ФАСОЛЬ ДЕМОБРЕНД КРАСНАЯ 400ГР Ж/Б')).toBe('Фасоль демобренд красная 425 мл');
    expect(nameFromCard('Pastella Fusilli түтік кеспесі жәш 450 г', 'Pastella Паста Fusilli (ФУЗИЛЛИ) 450 гр. NEW TUR')).toBe('Pastella Паста Fusilli 450 г');
  });

  it('drops a wholesale pack, abbreviations and codes', () => {
    expect(nameFromCard('Соль Демотұз йод п/п 1 кг', 'Cоль Демотуз пищ. йод.фасов. помол-1 в мешках 30 кг. С.П.Ф.2')).toBe('Соль Демотуз помол-1 1 кг');
    expect(nameFromCard('Су Demoqua п/қ 1 л', 'Вода Demoqua ПЭТ 1л Газированная')).toBe('Вода Demoqua 1 л');
  });

  it('keeps a quoted brand a name and does not end on «и» or «с»', () => {
    expect(nameFromCard('Demo Gold фундук пен мейіз шоколады фл/п 80 г', 'ШОКОЛАД МОЛОЧНЫЙ «ДЕМО ГОЛЬД» С ФУНДУКОМ И ИЗЮМОМ.')).toBe('Шоколад молочный Демо Гольд с фундуком и изюмом 80 г');
    expect(nameFromCard('Печенье Demovities шоколад дәмі 90 г', 'Печенье Demovities Digestives из цельнозерновых злаков с кремом и с ароматом 90гр')).toBe(
      'Печенье Demovities Digestives из цельнозерновых злаков с кремом 90 г',
    );
    expect(nameFromCard('Демо сдоба шығыс қаусырмасы конт 700 г', 'Пирог песочный "Восточный", Демо Сдоба')).toBe('Пирог песочный Восточный, Демо Сдоба 700 г');
  });

  it('leaves Russian names alone and gives nothing when the card has nothing better', () => {
    expect(nameFromCard('Молоко 1 л', 'МОЛОКО')).toBeNull();
    expect(nameFromCard('Ванильді эклер', null)).toBeNull();
    expect(nameFromCard('Шұжық-нан', 'Шұжық-нан')).toBeNull();
    expect(nameFromCard('Ванильді эклер', 'Эклер ванильный')).toBe('Эклер ванильный');
    expect(isKazakhName('Шұжық-нан')).toBe(true);
    expect(isKazakhName('Сосиска в тесте')).toBe(false);
  });
});
