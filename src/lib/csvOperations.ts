// Operations <-> table files. Pure: rows and categories in, operations and a summary out. Reads our own export and
// foreign files with other column names, delimiters, date and number formats. Only date and amount are required.
import { guessCategoryKey, guessType } from './autocat';
import { type ProductType, typeWithin } from './productTypes';
import { parseCsv, protectCell, toCsv, unprotectCell } from './csv';
import { normName } from './mmImport';
import { normalizeTag } from './notes';
import type { XlsxSheet } from './xlsx';

export type CsvColumn = 'date' | 'time' | 'kind' | 'amount' | 'category' | 'subcategory' | 'place' | 'from' | 'note' | 'tags' | 'item' | 'operation' | 'group' | 'currency' | 'account';

/** Normalized header names by column: Russian, English, what other apps call them. */
const ALIASES: Record<CsvColumn, string[]> = {
  date: ['дата', 'дата и время', 'date', 'datetime', 'date time', 'period'],
  time: ['время', 'time'],
  kind: ['тип', 'вид', 'доход расход', 'kind', 'type', 'transaction', 'income expense'],
  amount: ['сумма', 'итого', 'amount', 'sum', 'total', 'price', 'kzt'],
  category: ['категория', 'category'],
  subcategory: ['подкатегория', 'subcategory'],
  place: ['где', 'место', 'магазин', 'where', 'place', 'store', 'merchant', 'payee'],
  from: ['от кого', 'from'],
  note: ['комментарий', 'заметка', 'примечание', 'описание', 'note', 'comment', 'memo', 'description'],
  tags: ['теги', 'тег', 'tags', 'tag'],
  item: ['позиция', 'товар', 'item', 'product'],
  operation: ['операция', 'operation', 'id'],
  group: ['группа', 'group', 'сплит', 'split'],
  currency: ['валюта', 'currency'],
  account: ['счёт', 'счет', 'account', 'кошелёк', 'кошелек', 'wallet'],
};
const EXPENSE = ['расход', 'расходы', 'expense', 'expenses', 'exp'];
const INCOME = ['доход', 'доходы', 'income'];
const OUR_CURRENCY = ['kzt', 'тенге', 'tenge', '₸', ''];

/** Local "YYYY-MM-DDTHH:mm:ss"; a day alone gets noon. Slashes are read day first unless that cannot be. */
export function parseCsvDate(raw: string): string | null {
  const s = raw.trim();
  // a date cell of a spreadsheet: days since the end of 1899
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.round(Number(s) * 86400) * 1000).toISOString().slice(0, 19);
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  const local = s.match(/^(\d{1,2})([./])(\d{1,2})\2(\d{4}|\d{2})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  let y: number, m: number, d: number, time: (string | undefined)[];
  if (iso) {
    [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    time = iso.slice(4);
  } else if (local) {
    const [a, b] = [Number(local[1]), Number(local[3])];
    [d, m] = local[2] === '/' && b > 12 ? [b, a] : [a, b];
    y = Number(local[4]) + (local[4].length === 2 ? 2000 : 0);
    time = local.slice(5);
  } else return null;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const pad = (v: number | string) => String(v).padStart(2, '0');
  const clock = time[0] != null ? `${pad(time[0])}:${time[1]}:${time[2] ?? '00'}` : '12:00:00';
  return `${y}-${pad(m)}-${pad(d)}T${clock}`;
}

/** Tiyn with a sign. "1 500,50", "1,500.50", "-1500", "1.500 ₸" all read; three digits after one separator are thousands. */
export function parseCsvAmount(raw: string): number | null {
  let s = raw.replace(/−/g, '-').replace(/[^\d.,+-]/g, '');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    s = comma > dot ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '');
  } else if (comma >= 0 || dot >= 0) {
    const mark = comma >= 0 ? ',' : '.';
    const parts = s.split(mark);
    s = parts.length > 2 || parts[1].length === 3 ? parts.join('') : parts.join('.');
  }
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** An account of the app, found by its name; a file's account the app does not have is left out (an account needs its balance). */
export type CsvAccount = { id: number; name: string };
export type CsvCategory = { id: number; key: string | null; kind: 'expense' | 'income'; parentId: number | null; deleted: boolean; names: string[] };

/** A category of the file this app does not have yet: made when the import is written. */
export type NewCategory = { kind: 'expense' | 'income'; parentId: number | null; root: string | null; sub: string | null };
/** type: what the item or note names, when it fits the category (productTypes.typeWithin) */
export type CsvItem = { name: string; sum: number; categoryId: number | null; newCategory?: NewCategory; tags: string[]; type: ProductType | null };
export type CsvOperation = {
  kind: 'expense' | 'income';
  occurredAt: string;
  total: number;
  note: string | null;
  store: string | null;
  counterparty: string | null;
  accountId: number | null;
  items: CsvItem[];
};
export type CsvSummary = {
  from: string | null;
  to: string | null;
  expense: { count: number; sum: number };
  income: { count: number; sum: number };
  /** rows with no readable date, amount or type */
  bad: number;
  otherCurrency: number;
  already: number;
  /** rows without a category, and where they went */
  unmapped: { count: number; key: string | null }[];
  /** categories of the file this app does not have: they get created */
  created: { name: string; count: number }[];
};

/** What says "the same operation" against the database: the moment, the kind, whole tenge (a receipt's total rounds tiyn off). */
export const operationSignature = (occurredAt: string, kind: string, total: number) => `${occurredAt}|${kind}|${Math.round(total / 100)}`;

function categoryFinder(categories: CsvCategory[]) {
  // not deleted first: a deleted category gives way to a live one of the same name
  const ordered = [...categories].sort((a, b) => Number(a.deleted) - Number(b.deleted));
  const has = (c: CsvCategory, name: string) => c.names.some((n) => normName(n) === name);
  /** A category of the file: one that exists, or what to create; nothing when the row names none. */
  return (kind: CsvCategory['kind'], rawCategory: string, rawSub: string): { found?: CsvCategory; create?: NewCategory; label: string } => {
    // "Еда · Прочее" and "Еда / Прочее" in one column
    const [first, inner] = rawCategory.split(/\s[·/]\s/);
    const rootName = first.trim();
    const subName = (rawSub || inner || '').trim();
    const category = normName(rootName);
    const sub = normName(subName);
    const label = [rootName, subName].filter(Boolean).join(' · ');
    const own = ordered.filter((c) => c.kind === kind);
    const root = category ? own.find((c) => c.parentId == null && has(c, category)) : undefined;
    const child = sub ? own.find((c) => c.parentId != null && (!root || c.parentId === root.id) && has(c, sub)) : undefined;
    if (root && !sub) return { found: root, label };
    if (child && (root || !category)) return { found: child, label };
    if (root) return { create: { kind, parentId: root.id, root: null, sub: subName }, label };
    // a subcategory's name given as the category
    const named = category && !sub ? own.find((c) => has(c, category)) : undefined;
    if (named) return { found: named, label };
    if (!category && !sub) return { label };
    return { create: { kind, parentId: null, root: rootName || subName, sub: category && sub ? subName : null }, label };
  };
}

/** The sheet of a workbook that holds operations: the first with a date and an amount, visible ones first. */
export function operationSheet(sheets: XlsxSheet[]): string[][] | null {
  const ordered = [...sheets.filter((sheet) => !sheet.hidden), ...sheets.filter((sheet) => sheet.hidden)];
  return ordered.find((sheet) => columnsOf(sheet.rows[0] ?? []).date >= 0 && columnsOf(sheet.rows[0] ?? []).amount >= 0)?.rows ?? null;
}

function columnsOf(titles: string[]) {
  const header = titles.map((title) => normName(title));
  return Object.fromEntries(
    (Object.entries(ALIASES) as [CsvColumn, string[]][]).map(([column, names]) => [column, header.findIndex((title) => names.includes(title))]),
  ) as Record<CsvColumn, number>;
}

export const parseOperationsCsv = (text: string, categories: CsvCategory[], existing?: ReadonlyMap<string, number>, accounts?: CsvAccount[]) =>
  parseOperationRows(parseCsv(text), categories, existing, accounts);

/** Reads a file. `existing`: signatures already in the database and how many of each, so a file read twice adds nothing. */
export function parseOperationRows(
  rows: string[][],
  categories: CsvCategory[],
  existing: ReadonlyMap<string, number> = new Map(),
  accounts: CsvAccount[] = [],
): { operations: CsvOperation[]; summary: CsvSummary } | { error: 'notCsv' } {
  const at = columnsOf(rows[0] ?? []);
  if (at.date < 0 || at.amount < 0) return { error: 'notCsv' };

  const cell = (row: string[], column: CsvColumn) => (at[column] < 0 ? '' : unprotectCell((row[at[column]] ?? '').trim()));
  const body = rows.slice(1);
  // no type column: a file with negative amounts is a statement, where the positive ones came in
  const statement = at.kind < 0 && body.some((row) => (parseCsvAmount(cell(row, 'amount')) ?? 0) < 0);
  const find = categoryFinder(categories);
  const accountOf = (raw: string) => (raw ? (accounts.find((a) => normName(a.name) === normName(raw))?.id ?? null) : null);
  const fallback = (kind: CsvCategory['kind']) => categories.find((c) => c.key === (kind === 'income' ? 'income.other' : 'other'));

  const summary: CsvSummary = { from: null, to: null, expense: { count: 0, sum: 0 }, income: { count: 0, sum: 0 }, bad: 0, otherCurrency: 0, already: 0, unmapped: [], created: [] };
  const unmapped = new Map<string | null, number>();
  const created = new Map<string, number>();
  const groups = new Map<string, CsvOperation>();
  const parsed: CsvOperation[] = [];

  for (const row of body) {
    if (!OUR_CURRENCY.includes(cell(row, 'currency').toLowerCase())) {
      summary.otherCurrency++;
      continue;
    }
    const occurredAt = parseCsvDate(`${cell(row, 'date')} ${cell(row, 'time')}`);
    const amount = parseCsvAmount(cell(row, 'amount'));
    const type = normName(cell(row, 'kind'));
    const kind = at.kind >= 0 ? (EXPENSE.includes(type) ? 'expense' : INCOME.includes(type) ? 'income' : null) : statement && (amount ?? 0) > 0 ? 'income' : 'expense';
    if (!occurredAt || !amount || !kind) {
      summary.bad++;
      continue;
    }
    const rawCategory = cell(row, 'category');
    const rawSub = cell(row, 'subcategory');
    const note = cell(row, 'note');
    const itemName = cell(row, 'item');
    const { found, create, label } = find(kind, rawCategory, rawSub);
    let category = found;
    if (create) created.set(label, (created.get(label) ?? 0) + 1);
    else if (!category) {
      // the row names no category: the dictionary by what it does say
      const guess = guessCategoryKey(itemName || note);
      category = (guess ? categories.find((c) => c.key === guess && c.kind === kind) : undefined) ?? fallback(kind);
      const key = category?.key ?? null;
      unmapped.set(key, (unmapped.get(key) ?? 0) + 1);
    }
    const item: CsvItem = {
      name: itemName,
      sum: Math.abs(amount),
      categoryId: category?.id ?? null,
      newCategory: create,
      type: kind === 'expense' && (itemName || note) ? typeWithin(guessType(itemName || note), category?.key) : null,
      tags: [...new Set(cell(row, 'tags').split(/[,;\s]+/).map(normalizeTag).filter(Boolean))],
    };
    // rows with one operation number are the items of one operation
    const group = cell(row, 'operation');
    const open = group ? groups.get(group) : undefined;
    if (open) {
      open.items.push(item);
      open.total += item.sum;
      continue;
    }
    const operation: CsvOperation = {
      kind,
      occurredAt,
      total: item.sum,
      note: note || null,
      store: cell(row, 'place') || null,
      counterparty: cell(row, 'from') || null,
      accountId: accountOf(cell(row, 'account')),
      items: [item],
    };
    parsed.push(operation);
    if (group) groups.set(group, operation);
  }

  const left = new Map(existing);
  const operations = parsed.filter((op) => {
    const signature = operationSignature(op.occurredAt, op.kind, op.total);
    const count = left.get(signature) ?? 0;
    if (count === 0) return true;
    left.set(signature, count - 1);
    summary.already++;
    return false;
  });
  for (const op of operations) {
    summary[op.kind].count++;
    summary[op.kind].sum += op.total;
    const day = op.occurredAt.slice(0, 10);
    if (!summary.from || day < summary.from) summary.from = day;
    if (!summary.to || day > summary.to) summary.to = day;
  }
  summary.unmapped = [...unmapped].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  summary.created = [...created].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return { operations, summary };
}

export type CsvExportRow = {
  operation: number;
  occurredAt: string;
  kind: 'expense' | 'income';
  sum: number;
  category: string;
  subcategory: string;
  place: string | null;
  from: string | null;
  note: string | null;
  tags: string[] | null;
  item: string | null;
  group: string | null;
  /** the account's name; the column is in the file only when some operation has one */
  account?: string | null;
  /** a receipt that counts but has no items yet: one row with its QR total, «ждёт чек» in the item column */
  waiting?: boolean;
};

const EXPORT_COLUMNS: CsvColumn[] = ['date', 'kind', 'amount', 'account', 'category', 'subcategory', 'place', 'from', 'note', 'tags', 'item', 'group', 'operation'];
const TITLES: Record<'ru' | 'en', Record<string, string>> = {
  ru: { date: 'Дата', kind: 'Тип', amount: 'Сумма', account: 'Счёт', category: 'Категория', subcategory: 'Подкатегория', place: 'Где', from: 'От кого', note: 'Комментарий', tags: 'Теги', item: 'Позиция', group: 'Группа', operation: 'Операция', expense: 'Расход', income: 'Доход', waiting: 'Ждёт чек' },
  en: { date: 'Date', kind: 'Type', amount: 'Amount', account: 'Account', category: 'Category', subcategory: 'Subcategory', place: 'Where', from: 'From', note: 'Note', tags: 'Tags', item: 'Item', group: 'Group', operation: 'Operation', expense: 'Expense', income: 'Income', waiting: 'Receipt pending' },
};

/** One row per item; no «Счёт» column for someone without accounts. Russian spreadsheets expect ";" and a decimal comma, English ones "," and a dot. */
export function operationsToCsv(rows: CsvExportRow[], lang: 'ru' | 'en'): string {
  const titles = TITLES[lang];
  const money = (tiyn: number) => {
    const text = (tiyn / 100).toFixed(2);
    return lang === 'ru' ? text.replace('.', ',') : text;
  };
  const withAccount = rows.some((r) => r.account);
  const columns = EXPORT_COLUMNS.filter((column) => withAccount || column !== 'account');
  return toCsv(
    [
      columns.map((column) => titles[column]),
      ...rows.map((r) => [
        r.occurredAt.replace('T', ' '),
        titles[r.kind],
        money(r.sum),
        ...(withAccount ? [protectCell(r.account ?? '')] : []),
        protectCell(r.category),
        protectCell(r.subcategory),
        protectCell(r.place ?? ''),
        protectCell(r.from ?? ''),
        protectCell(r.note ?? ''),
        protectCell((r.tags ?? []).join(', ')),
        protectCell(r.waiting ? titles.waiting : (r.item ?? '')),
        protectCell(r.group ?? ''),
        String(r.operation),
      ]),
    ],
    lang === 'ru' ? ';' : ',',
  );
}
