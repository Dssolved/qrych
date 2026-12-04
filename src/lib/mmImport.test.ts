import { describe, expect, it } from 'vitest';

import { type MmCategory, type MmOperation, normName, parseMm } from './mmImport';

// A synthetic Money Manager: the real export never goes into the repository.
let uid = 0;
const cats: MmCategory[] = [];
function cat(name: string, type: 0 | 1, parent?: string) {
  const c = { uid: `c${++uid}`, name, type, pUid: parent ?? '0', isDel: 0 };
  cats.push(c);
  return c.uid;
}
const FOOD = cat('🥩 Food', 1);
const CAFE = cat('🍔 Canteen/cafe/fast food', 1);
const TRANSPORT = cat('🚌 Transport', 1);
const SUBS = cat('🔗 Subscriptions', 1);
const HEALTH = cat('💊 Health', 1);
const FUN = cat('🎉 Entertainments', 1);
const MUNICIPAL = cat('🏠 Municipal services', 1);
const SMALL = cat('🛍️ Small purchases', 1);
const BIG = cat('💸 Big purchases', 1);
const CLOTHES = cat('🧦 Clothes/shoes', 1);
const HOUSEHOLD = cat('🧻 Household goods', 1);
const FOR_HOME = cat('Для дома', 1);
const OTHER = cat('💬 Other', 1);
const SALARY = cat('💰 Зарплата', 0);
const WORK = cat('Работа', 0);
const SCHOLARSHIP = cat('🎓 Стипендия', 0);
const DEPOSIT = cat('🏦 Депозит', 0);
const INCOME_OTHER = cat('Другое', 0);
const MYSTERY = cat('🦄 Unicorns', 1);

const sub = (name: string, parent: string) => cat(name, 1, parent);
const C = {
  bread: sub('🍞 Bread', FOOD),
  dairy: sub('🍼 Dairy products', FOOD),
  nuts: sub('🥜 Dried fruit and nuts', FOOD),
  foodOther: sub('Other', FOOD),
  foodMystery: sub('Exotic', FOOD),
  fastfood: sub('🌭 Fast-food', CAFE),
  narxoz: sub('❌Narxoz Canteen', CAFE),
  ready: sub('Ready meals', CAFE),
  bus: sub('🚇 Bus/Metro', TRANSPORT),
  taxi: sub('🚕 Taxi', TRANSPORT),
  transportOther: sub('Other', TRANSPORT),
  claude: sub('Cloude', SUBS),
  yandex: sub('Yandex Plus', SUBS),
  healthHealth: sub('Health', HEALTH),
  hospital: sub('Hospital', HEALTH),
  medicine: sub('Medicine', HEALTH),
  care: sub('Care products', HEALTH),
  steam: sub('Steam', FUN),
};

const BOOKS = cat('📚 Books', 1);
const SPORT = cat('⚽ Sport', 1);
const HAIRCUT = cat('💇 Haircut', 1);
const GIFTS = cat('🎁 Gifts', 1);

let opUid = 0;
function op(ctgUid: string, note = '', extra: Partial<MmOperation> = {}): MmOperation {
  const type = cats.find((c) => c.uid === ctgUid)?.type ?? 1;
  return {
    uid: `o${++opUid}`,
    wdate: '2026-10-15',
    zdate: new Date(2026, 9, 15, 13, 45, 7).getTime(),
    doType: String(type),
    amount: 1234.56,
    zmoney: '1234.56',
    note,
    ctgUid,
    currencyUid: 'KZT_KZT',
    isDel: 0,
    ...extra,
  };
}

const keyOf = (o: MmOperation) => parseMm(cats, [o]).transactions[0]?.categoryKey;

describe('Money Manager mapping', () => {
  it('a product type from the note, only when it fits the category', () => {
    const typeOf = (o: MmOperation) => parseMm(cats, [o]).transactions[0]?.type;
    expect(typeOf(op(C.dairy, 'кефир 1%'))).toBe('fermented');
    // coffee is food; under fast food the note says where, not what
    expect(typeOf(op(C.fastfood, 'кофе'))).toBeNull();
    expect(typeOf(op(C.dairy))).toBeNull();
  });

  it('normalizes names: no emoji, spaces or case', () => {
    expect(normName('❌Narxoz Canteen')).toBe('narxoz canteen');
    expect(normName('Canteen/cafe/fast food')).toBe('canteen cafe fast food');
    expect(normName('🌭 Fast-food')).toBe('fast food');
  });

  it('food, cafe, transport, subscriptions, health, fun', () => {
    expect(keyOf(op(C.bread))).toBe('food.bread');
    expect(keyOf(op(C.dairy))).toBe('food.dairy');
    expect(keyOf(op(C.nuts))).toBe('food.nuts');
    expect(keyOf(op(FOOD))).toBe('food');
    expect(keyOf(op(C.foodOther))).toBe('food');
    expect(keyOf(op(CAFE))).toBe('cafe');
    expect(keyOf(op(C.fastfood))).toBe('cafe.fastfood');
    expect(keyOf(op(C.narxoz))).toBe('cafe.canteen');
    expect(keyOf(op(C.ready))).toBe('cafe.ready');
    expect(keyOf(op(C.bus))).toBe('transport.public');
    expect(keyOf(op(C.taxi))).toBe('transport.taxi');
    expect(keyOf(op(C.transportOther, 'Билет на поезд Алматы — Астана'))).toBe('transport.tickets');
    expect(keyOf(op(C.transportOther, 'Багаж'))).toBe('transport.tickets');
    expect(keyOf(op(C.transportOther, 'Канатка'))).toBe('transport.tickets');
    expect(keyOf(op(C.transportOther, 'Бензин'))).toBe('transport');
    expect(keyOf(op(C.transportOther))).toBe('transport');
    expect(keyOf(op(C.claude))).toBe('subs.claude');
    expect(keyOf(op(C.yandex))).toBe('subs.yandex');
    expect(keyOf(op(SUBS))).toBe('subs');
    expect(keyOf(op(C.healthHealth))).toBe('health.doctors');
    expect(keyOf(op(C.hospital))).toBe('health.doctors');
    expect(keyOf(op(C.medicine))).toBe('health.medicine');
    expect(keyOf(op(C.care))).toBe('health.care');
    expect(keyOf(op(HEALTH))).toBe('health');
    expect(keyOf(op(GIFTS))).toBe('gifts');
    expect(keyOf(op(FUN))).toBe('fun');
    expect(keyOf(op(C.steam))).toBe('fun.games');
    expect(keyOf(op(BOOKS))).toBe('fun.books');
    expect(keyOf(op(SPORT))).toBe('things.gear');
    expect(keyOf(op(HAIRCUT))).toBe('health');
  });

  it('housing by the note', () => {
    expect(keyOf(op(MUNICIPAL, 'Аренда квартиры'))).toBe('housing.rent');
    expect(keyOf(op(MUNICIPAL, 'Общежитие'))).toBe('housing.rent');
    expect(keyOf(op(MUNICIPAL, 'Казактелеком'))).toBe('housing.internet');
    expect(keyOf(op(MUNICIPAL, 'Интернет'))).toBe('housing.internet');
    expect(keyOf(op(MUNICIPAL, 'Свет'))).toBe('housing.utilities');
  });

  it('things by the note', () => {
    expect(keyOf(op(SMALL, 'Монитор'))).toBe('things.electronics');
    expect(keyOf(op(SMALL, 'Клава'))).toBe('things.electronics');
    expect(keyOf(op(SMALL, 'Удлинитель'))).toBe('household.goods');
    expect(keyOf(op(SMALL, 'Треккинговые палки'))).toBe('things.gear');
    expect(keyOf(op(SMALL, 'Перчатки'))).toBe('things.clothes');
    expect(keyOf(op(SMALL, 'Ремешок для часов'))).toBe('things.misc');
    expect(keyOf(op(SMALL, 'Что-то непонятное'))).toBe('things');
    expect(keyOf(op(BIG, 'Велосипед'))).toBe('things.gear');
    expect(keyOf(op(BIG, 'Стол'))).toBe('things');
    expect(keyOf(op(CLOTHES, 'Обувь'))).toBe('things.shoes');
    expect(keyOf(op(CLOTHES, 'Куртка'))).toBe('things.clothes');
    expect(keyOf(op(HOUSEHOLD, 'Губки'))).toBe('household.goods');
    expect(keyOf(op(FOR_HOME, 'Порошок'))).toBe('household.chemicals');
    expect(keyOf(op(FOR_HOME, 'Монитор'))).toBe('household');
    expect(keyOf(op(HOUSEHOLD, 'Шампунь'))).toBe('health.care');
    expect(keyOf(op(HOUSEHOLD, 'Лезвия'))).toBe('health.care');
  });

  it('other expenses by the note', () => {
    expect(keyOf(op(OTHER, 'Стрижка'))).toBe('health');
    expect(keyOf(op(OTHER, 'Nothing'))).toBe('things.electronics');
    expect(keyOf(op(OTHER, 'Билеты на поезд'))).toBe('transport.tickets');
    expect(keyOf(op(OTHER, 'Бенз'))).toBe('transport');
    expect(keyOf(op(OTHER, 'Карта онай'))).toBe('transport');
    expect(keyOf(op(OTHER, 'Транспортная карта'))).toBe('transport');
    expect(keyOf(op(OTHER, 'Чемодан'))).toBe('things');
    expect(keyOf(op(OTHER, 'Штраф'))).toBe('other');
  });

  it('income', () => {
    expect(keyOf(op(SALARY))).toBe('income.salary');
    expect(keyOf(op(WORK))).toBe('income.salary');
    expect(keyOf(op(SCHOLARSHIP))).toBe('income.scholarship');
    expect(keyOf(op(DEPOSIT))).toBe('income.deposit');
    expect(keyOf(op(INCOME_OTHER, 'От мамы'))).toBe('income.family');
    expect(keyOf(op(INCOME_OTHER, 'Подарок от мамы'))).toBe('income.family');
    expect(keyOf(op(INCOME_OTHER, 'От бабушки'))).toBe('income.family');
    expect(keyOf(op(INCOME_OTHER, 'Deposit'))).toBe('income.deposit');
    expect(keyOf(op(INCOME_OTHER, 'Продал велосипед'))).toBe('income.other');
  });

  it('what the table does not know goes to the section or Other, and is listed', () => {
    const { transactions, summary } = parseMm(cats, [op(MYSTERY, 'x'), op(C.foodMystery), op(MYSTERY)]);
    expect(transactions.map((t) => t.categoryKey)).toEqual(['other', 'food', 'other']);
    expect(summary.unmapped).toEqual([
      { name: '🦄 Unicorns', count: 2, key: 'other' },
      { name: '🥩 Food → Exotic', count: 1, key: 'food' },
    ]);
  });
});

describe('Money Manager operations', () => {
  it('amount, date and time, note', () => {
    const [tx] = parseMm(cats, [op(C.bread, '  Бородинский ', { amount: 12129.41 })]).transactions;
    expect(tx).toMatchObject({ kind: 'expense', total: 1212941, occurredAt: '2026-10-15T13:45:07', note: 'Бородинский', externalId: expect.any(String) });
    // the note always moves, also when it chose the category
    expect(parseMm(cats, [op(MUNICIPAL, 'Аренда квартиры')]).transactions[0].note).toBe('Аренда квартиры');
    expect(parseMm(cats, [op(SALARY, '', { amount: null, zmoney: '350000' })]).transactions[0]).toMatchObject({ kind: 'income', total: 35000000, note: null });
  });

  it('skips adjustments, deleted, service, later and foreign-currency entries; counts them', () => {
    const { transactions, summary } = parseMm(cats, [
      op(C.bread),
      op('-4', 'Difference'),
      op(C.bread, '', { isDel: 1 }),
      op(C.bread, '', { doType: '7' }),
      op(C.bread, '', { wdate: '2026-11-01' }),
      op(C.bread, '', { currencyUid: 'USD_KZT' }),
    ]);
    expect(transactions).toHaveLength(1);
    expect(summary.skipped).toEqual({ adjustments: 1, afterCutoff: 1, deleted: 1, service: 1, otherCurrency: 1 });
    expect(summary.otherCurrencies).toEqual(['USD_KZT']);
  });

  it('a second import skips what is already in', () => {
    const ops = [op(C.bread), op(SALARY)];
    const { transactions, summary } = parseMm(cats, ops, new Set([ops[0].uid]));
    expect(transactions.map((t) => t.externalId)).toEqual([ops[1].uid]);
    expect(summary.already).toBe(1);
  });

  it('summary: period, totals by kind and by section', () => {
    const { summary } = parseMm(cats, [
      op(C.bread, '', { wdate: '2022-12-05', amount: 100 }),
      op(C.dairy, '', { wdate: '2023-03-01', amount: 50 }),
      op(C.taxi, '', { amount: 300 }),
      op(SALARY, '', { amount: 1000 }),
    ]);
    expect(summary).toMatchObject({ from: '2022-12-05', to: '2026-10-15', expense: { count: 3, sum: 45000 }, income: { count: 1, sum: 100000 } });
    expect(summary.bySection).toEqual([
      { key: 'income.salary', count: 1, sum: 100000 },
      { key: 'transport', count: 1, sum: 30000 },
      { key: 'food', count: 2, sum: 15000 },
    ]);
  });
});
