import { describe, expect, it } from 'vitest';

import { ONAY_FARE, parseKaspiPush, readTenge } from './kaspiPush';

// Made-up amounts, shops and names in the shapes of real pushes (SOURCES.md → «Уведомления Kaspi»).
const gold = (text: string) => parseKaspiPush('Kaspi Gold', text);

describe('readTenge', () => {
  it('reads thousands with any space', () => {
    expect(readTenge('Покупка: 12 345 ₸')).toBe(1234500);
    expect(readTenge('Покупка: 12 345 ₸')).toBe(1234500);
    expect(readTenge('Доступно: 0 ₸')).toBe(0);
    expect(readTenge('Покупка: 99,50 ₸')).toBe(9950);
  });
});

describe('parseKaspiPush', () => {
  it('a purchase: amount, shop, balance', () => {
    expect(gold('Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸')).toEqual({
      kind: 'purchase',
      amount: 125000,
      merchant: 'TAXI.CO',
      foreign: null,
      balance: 875000,
    });
  });

  it('a purchase in dollars: the tenge in brackets, the dollars kept', () => {
    expect(gold('Покупка: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 1 000 ₸')).toEqual({
      kind: 'purchase',
      amount: 230000,
      merchant: 'Some Software Inc',
      foreign: '5 $',
      balance: 100000,
    });
  });

  it('a cancelled purchase', () => {
    expect(gold('Отмена покупки: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 3 300 ₸')).toMatchObject({
      kind: 'cancel',
      amount: 230000,
      merchant: 'Some Software Inc',
    });
  });

  it('a transfer from a person has no balance line', () => {
    expect(gold('Пополнение: 1 250 ₸\nИван И.')).toEqual({ kind: 'transfer', amount: 125000, from: 'Иван И.', balance: null });
  });

  it('a top-up from another bank', () => {
    expect(gold('Пополнение: 100 000 ₸\nС другого банка\nДоступно: 100 500 ₸')).toEqual({ kind: 'bank', amount: 10000000, balance: 10050000 });
  });

  it('an Onay ride has no amount: the fare is put in', () => {
    expect(parseKaspiPush('Платежи', 'Билет Onay. Оплата проезда')).toEqual({ kind: 'transit', amount: ONAY_FARE });
  });

  it('a one-time code is ignored', () => {
    expect(gold('Вы совершаете платеж в Some Software Inc 5 $\nКод: 123456')).toEqual({ kind: 'ignored' });
  });

  it('ads and delivery statuses are ignored, even with ₸ in them', () => {
    expect(parseKaspiPush('Начните с приятного', '2000 Бонусов за первую покупку от 5000 ₸ С Kaspi Red!')).toEqual({ kind: 'ignored' });
    expect(parseKaspiPush('Магазин на Kaspi.kz', 'Курьер забрал заказ.')).toEqual({ kind: 'ignored' });
    expect(parseKaspiPush('Kaspi Gold', null)).toEqual({ kind: 'ignored' });
  });

  it('deposit interest: the amount on its own line, the deposit and its balance', () => {
    expect(parseKaspiPush('Kaspi Депозит D-007', 'Проценты за март: \n 4 321,09 ₸\nНа Депозите: 654 321,98 ₸')).toEqual({
      kind: 'interest',
      amount: 432109,
      account: 'D-007',
      balance: 65432198,
    });
  });

  it('deposit interest under «Депозиты»: the deposit on the first line, a plus before the amount', () => {
    expect(parseKaspiPush('Депозиты', 'Kaspi Депозит D-004\nПроценты за май: \n+5 432,10 ₸\nНа Депозите: 765 432,10 ₸')).toEqual({
      kind: 'interest',
      amount: 543210,
      account: 'D-004',
      balance: 76543210,
    });
  });

  it('«Проценты» with no deposit named is not interest', () => {
    expect(parseKaspiPush('Kaspi Gold', 'Проценты за май: \n+5 432,10 ₸')).toEqual({ kind: 'ignored' });
  });

  it('a money push of an unknown shape is shown as is', () => {
    expect(parseKaspiPush('Kaspi Депозит', 'Вознаграждение: 1 234 ₸\nДоступно: 500 000 ₸')).toEqual({
      kind: 'unknown',
      amount: 123400,
      text: 'Вознаграждение: 1 234 ₸\nДоступно: 500 000 ₸',
    });
  });
});
