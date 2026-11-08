import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { isZip, readXlsx } from './xlsx';

const xml = (s: string) => strToU8(`<?xml version="1.0"?>${s}`);
const book = zipSync({
  'xl/workbook.xml': xml('<workbook xmlns:r="x"><sheets><sheet name="Служебный &amp; 1" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Data" sheetId="2" r:id="rId2"/></sheets></workbook>'),
  'xl/_rels/workbook.xml.rels': xml('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>'),
  'xl/sharedStrings.xml': xml('<sst><si><t>Дата</t></si><si><t>Сумма</t></si><si><r><t>Ко</t></r><r><t xml:space="preserve">фе &amp; чай</t></r></si></sst>'),
  'xl/worksheets/sheet1.xml': xml('<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>'),
  'xl/worksheets/sheet2.xml': xml(
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="A3" t="inlineStr"><is><t>2026-01-02</t></is></c><c r="B3"/><c r="C3"><v>1500.25</v></c><c r="AB3" t="s"><v>2</v></c></row></sheetData></worksheet>',
  ),
});

describe('xlsx', () => {
  it('tells a zip from a text file', () => {
    expect(isZip(book)).toBe(true);
    expect(isZip(strToU8('Дата;Сумма'))).toBe(false);
  });

  it('reads sheets with their names, hidden state and escapes', () => {
    const [first, second] = readXlsx(book);
    expect(first).toMatchObject({ name: 'Служебный & 1', hidden: true });
    expect(second).toMatchObject({ name: 'Data', hidden: false });
  });

  it('keeps cells in their columns: shared, inline and number cells, empty ones between', () => {
    const rows = readXlsx(book)[1].rows;
    expect(rows[0]).toEqual(['Дата', '', 'Сумма']);
    expect(rows[1]).toEqual([]);
    expect(rows[2][0]).toBe('2026-01-02');
    expect(rows[2][2]).toBe('1500.25');
    expect(rows[2][27]).toBe('Кофе & чай');
  });
});
