import { describe, expect, it } from 'vitest';

import { type CsvCategory, type CsvOperation, operationSheet, operationsToCsv, parseCsvAmount, parseCsvDate, parseOperationRows, parseOperationsCsv } from './csvOperations';

const cat = (id: number, key: string | null, name: string, parentId: number | null = null, kind: CsvCategory['kind'] = 'expense', deleted = false): CsvCategory => ({ id, key, kind, parentId, deleted, names: [name] });
const categories = [
  cat(1, 'food', 'Food'),
  cat(2, 'food.bread', 'Bread', 1),
  cat(3, 'other', 'Other'),
  cat(4, 'transport', 'Transport'),
  cat(5, 'transport.taxi', 'Taxi', 4),
  cat(6, 'income.salary', 'Salary', null, 'income'),
  cat(7, 'income.other', 'Other income', null, 'income'),
];
const parsed = (text: string, existing?: Map<string, number>) => {
  const result = parseOperationsCsv(text, categories, existing);
  if ('error' in result) throw new Error(result.error);
  return result;
};

describe('amounts', () => {
  it.each([
    ['1 500,50', 150050],
    ['1,500.50', 150050],
    ['1.500,50', 150050],
    ['-1500', -150000],
    ['1.500 ₸', 150000],
    ['1500.5', 150050],
    ['1 234 567', 123456700],
    ['−20,00', -2000],
    ['+30', 3000],
    ['10 160,44', 1016044],
  ])('%s', (raw, tiyn) => expect(parseCsvAmount(raw)).toBe(tiyn));

  it('not a number', () => {
    expect(parseCsvAmount('abc')).toBeNull();
    expect(parseCsvAmount('')).toBeNull();
  });
});

describe('dates', () => {
  it.each([
    ['2026-11-05 19:20:30', '2026-11-05T19:20:30'],
    ['2026-11-05', '2026-11-05T12:00:00'],
    ['2026-11-05 23:18', '2026-11-05T23:18:00'],
    ['05.11.2026 9:05', '2026-11-05T09:05:00'],
    ['05.11.26', '2026-11-05T12:00:00'],
    ['11/25/2026', '2026-11-25T12:00:00'],
    ['25/11/2026', '2026-11-25T12:00:00'],
    ['46000', '2025-12-09T00:00:00'],
    ['46000.5', '2025-12-09T12:00:00'],
  ])('%s', (raw, iso) => expect(parseCsvDate(raw)).toBe(iso));

  it('not a date', () => {
    expect(parseCsvDate('31.02.2026')).toBeNull();
    expect(parseCsvDate('вчера')).toBeNull();
  });
});

describe('reading a file', () => {
  it('needs a date and an amount', () => {
    expect(parseOperationsCsv('a;b\n1;2', categories)).toEqual({ error: 'notCsv' });
    expect(parseOperationsCsv('', categories)).toEqual({ error: 'notCsv' });
  });

  it('reads another app\'s columns and counts what it cannot', () => {
    const { operations, summary } = parsed(
      'Date,Amount,Type,Category,Subcategory,Note,Currency,Tags\n2026-10-01,"1,000.00",Exp.,Food,Bread,Lunch,KZT,"a, #B"\n2026-10-02,500,Income,Salary,,,KZT,\nbad,100,Exp.,,,,KZT,\n2026-10-03,5,Transfer-Out,,,,KZT,\n2026-10-04,5,Exp.,,,,USD,\n',
    );
    expect(summary.bad).toBe(2);
    expect(summary.otherCurrency).toBe(1);
    expect(operations[0]).toMatchObject({ kind: 'expense', total: 100000, note: 'Lunch' });
    expect(operations[0].items[0]).toMatchObject({ categoryId: 2, tags: ['a', 'b'] });
    expect(operations[1]).toMatchObject({ kind: 'income', total: 50000 });
    expect(operations[1].items[0].categoryId).toBe(6);
  });

  it('joins separate date and time columns', () => {
    expect(parsed('Дата;Время;Сумма\n2026-01-02;10:30;5').operations[0].occurredAt).toBe('2026-01-02T10:30:00');
  });

  it('without a type column: negative amounts make it a statement', () => {
    expect(parsed('Дата;Сумма\n01.10.2026;-100\n02.10.2026;200').operations.map((o) => o.kind)).toEqual(['expense', 'income']);
    expect(parsed('Дата;Сумма\n01.10.2026;100').operations[0].kind).toBe('expense');
  });

  it('skips the currency only when it is another one', () => {
    expect(parsed('Дата;Сумма;Валюта\n01.10.2026;100;тенге\n02.10.2026;100;\n03.10.2026;100;RUB').operations).toHaveLength(2);
  });

  it('joins rows of one operation number into its items', () => {
    const { operations } = parsed('Дата;Сумма;Операция;Теги;Позиция\n2026-10-10;100;7;а;хлеб\n2026-10-10;50;7;б;сыр\n2026-10-11;30;;;\n');
    expect(operations).toHaveLength(2);
    expect(operations[0].total).toBe(15000);
    expect(operations[0].items.map((i) => [i.name, i.tags[0]])).toEqual([['хлеб', 'а'], ['сыр', 'б']]);
  });

  it('a file read twice adds nothing, while equal rows of one file all count', () => {
    const text = 'Дата;Сумма\n2026-10-11;30\n2026-10-11;30\n2026-10-12;40\n';
    expect(parsed(text).operations).toHaveLength(3);
    const again = parsed(text, new Map([['2026-10-11T12:00:00|expense|30', 1], ['2026-10-12T12:00:00|expense|40', 1]]));
    expect(again.summary.already).toBe(2);
    expect(again.operations).toHaveLength(1);
  });
});

describe('categories of a file', () => {
  const firstItem = (row: string) => parsed(`Дата;Сумма;Категория;Подкатегория;Комментарий\n${row}`).operations[0].items[0];

  it('finds a section, a subcategory, and a subcategory named as the category', () => {
    expect(firstItem('2026-02-01;1;food;;').categoryId).toBe(1);
    expect(firstItem('2026-02-01;1;Food;BREAD ;').categoryId).toBe(2);
    expect(firstItem('2026-02-01;1;Taxi;;').categoryId).toBe(5);
    expect(firstItem('2026-02-01;1;Food · Bread;;').categoryId).toBe(2);
  });

  it('prefers a live category over a deleted one of the same name', () => {
    const result = parseOperationsCsv('Дата;Сумма;Категория\n2026-02-01;1;Food', [cat(9, null, 'Food', null, 'expense', true), ...categories]);
    expect('operations' in result && result.operations[0].items[0].categoryId).toBe(1);
  });

  it('creates what is missing: a subcategory under an existing section, or a section with one', () => {
    expect(firstItem('2026-02-01;1;Food;Lunches;').newCategory).toEqual({ kind: 'expense', parentId: 1, root: null, sub: 'Lunches' });
    expect(firstItem('2026-02-01;1;Shopping;Clothes;').newCategory).toEqual({ kind: 'expense', parentId: null, root: 'Shopping', sub: 'Clothes' });
    expect(firstItem('2026-02-01;1;Education;;').newCategory).toEqual({ kind: 'expense', parentId: null, root: 'Education', sub: null });
  });

  it('lists what will be created, the most used first', () => {
    const { summary } = parsed('Дата;Сумма;Категория;Подкатегория\n2026-02-01;1;Food;Lunches\n2026-02-02;1;Education;\n2026-02-03;1;Food;Lunches\n');
    expect(summary.created).toEqual([{ name: 'Food · Lunches', count: 2 }, { name: 'Education', count: 1 }]);
    expect(summary.unmapped).toEqual([]);
  });

  it('a row with no category goes by the dictionary, else to Other', () => {
    const { operations, summary } = parsed('Дата;Сумма;Категория;Комментарий\n2026-02-05;5;;фывапр\n');
    expect(operations[0].items[0].categoryId).toBe(3);
    expect(operations[0].items[0].newCategory).toBeUndefined();
    expect(summary.unmapped).toEqual([{ key: 'other', count: 1 }]);
  });
});

describe('sheets of a workbook', () => {
  const sheet = (name: string, hidden: boolean, titles: string[]) => ({ name, hidden, rows: [titles] });

  it('takes the first with a date and an amount, visible ones first', () => {
    const rows = operationSheet([sheet('Manifest', false, ['key', 'value']), sheet('Old', true, ['Date', 'Amount']), sheet('Records', false, ['Date', 'Price']), sheet('Transfers', false, ['Date', 'Amount'])]);
    expect(rows?.[0]).toEqual(['Date', 'Price']);
  });

  it('none: not a file of operations', () => {
    expect(operationSheet([sheet('x', false, ['a'])])).toBeNull();
  });

  it('reads the rows of the sheet it took', () => {
    const rows = operationSheet([{ name: 'r', hidden: false, rows: [['Date', 'Time', 'Price', 'Transaction'], ['2026-11-06', '23:18', '2 850', 'Expense']] }])!;
    const result = parseOperationRows(rows, categories);
    expect('operations' in result && result.operations[0]).toMatchObject({ occurredAt: '2026-11-06T23:18:00', total: 285000, kind: 'expense' });
  });
});

describe('export', () => {
  const row = { operation: 7, occurredAt: '2026-10-10T10:00:00', kind: 'expense' as const, sum: 150050, category: 'Food', subcategory: 'Bread', place: 'Magnum', from: null, note: 'a;b', tags: ['x', 'y'], item: null, group: null };

  it('suits a Russian spreadsheet in Russian and an English one in English', () => {
    expect(operationsToCsv([row], 'ru')).toContain('2026-10-10 10:00:00;Расход;1500,50;Food;Bread;Magnum;;"a;b";x, y;;;7');
    expect(operationsToCsv([row], 'en')).toContain('2026-10-10 10:00:00,Expense,1500.50,Food,Bread,Magnum,,a;b,"x, y",,,7');
  });

  it.each(['ru', 'en'] as const)('reads back in %s', (lang) => {
    const { operations } = parsed(operationsToCsv([row], lang));
    expect(operations[0]).toMatchObject<Partial<CsvOperation>>({ total: 150050, note: 'a;b', store: 'Magnum', occurredAt: row.occurredAt });
    expect(operations[0].items[0]).toMatchObject({ categoryId: 2, tags: ['x', 'y'] });
  });

  it('a formula in a note stays text in the file and comes back whole', () => {
    const text = operationsToCsv([{ ...row, note: '=HYPERLINK("x")' }], 'ru');
    expect(text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(parsed(text).operations[0].note).toBe('=HYPERLINK("x")');
  });
});
