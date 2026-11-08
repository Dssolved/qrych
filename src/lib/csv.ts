// CSV as text and rows: quotes, delimiters, the BOM Excel wants. Knows nothing about operations.

const DELIMITERS = [';', ',', '\t'];

/** The delimiter is whichever splits the first line the most, outside quotes. */
function detectDelimiter(text: string): string {
  const counts = new Map(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}

const quote = (value: string, delimiter: string) =>
  value.includes(delimiter) || /["\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** Text for a file: the BOM makes Excel read it as UTF-8. */
export const toCsv = (rows: string[][], delimiter: string) => `﻿${rows.map((row) => row.map((value) => quote(value, delimiter)).join(delimiter)).join('\r\n')}\r\n`;

/** A spreadsheet runs a cell starting with these as a formula, and store names come from outside. */
export const protectCell = (value: string) => (/^[=+\-@]/.test(value) ? `'${value}` : value);
export const unprotectCell = (value: string) => value.replace(/^'(?=[=+\-@])/, '');
