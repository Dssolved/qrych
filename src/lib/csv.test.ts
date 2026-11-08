import { describe, expect, it } from 'vitest';

import { parseCsv, protectCell, toCsv, unprotectCell } from './csv';

describe('csv', () => {
  it('reads quotes, a BOM, line breaks in cells; skips empty rows', () => {
    expect(parseCsv('﻿a;b\r\n"x;1";"he said ""hi"""\n\n"multi\nline";2')).toEqual([
      ['a', 'b'],
      ['x;1', 'he said "hi"'],
      ['multi\nline', '2'],
    ]);
  });

  it('finds the delimiter', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('reads back what it wrote', () => {
    expect(parseCsv(toCsv([['x;y', 'q"r', 'z']], ';'))).toEqual([['x;y', 'q"r', 'z']]);
  });

  it('keeps a spreadsheet from running a cell as a formula, and takes that back', () => {
    expect(protectCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(protectCell('Кафе')).toBe('Кафе');
    expect(unprotectCell("'=SUM(A1)")).toBe('=SUM(A1)');
    expect(unprotectCell("'обычный")).toBe("'обычный");
  });
});
