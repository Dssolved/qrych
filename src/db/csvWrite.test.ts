/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import { type CsvCategory, type CsvOperation, operationsToCsv, parseOperationsCsv } from '@/lib/csvOperations';

import type { Sql } from './backup';
import { deleteCsvImport, existingSignatures, readCsvExport, writeCsvImport } from './csvWrite';
import { countImported } from './importWrite';

let db: DatabaseSync;
let sql: Sql;
beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync('drizzle').filter((name) => name.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) db.exec(stmt);
  }
  sql = {
    exec: (s) => db.exec(s),
    run: (s, params) => void db.prepare(s).run(...(params as never[])),
    all: (s, params = []) => db.prepare(s).all(...(params as never[])) as Record<string, unknown>[],
  };
});

type Row = { id: number; key: string | null; kind: 'expense' | 'income'; parent_id: number | null; deleted: number; name: string };
const categories = (): CsvCategory[] =>
  (db.prepare('SELECT id, key, kind, parent_id, deleted, name FROM categories').all() as unknown as Row[]).map((c) => ({ id: c.id, key: c.key, kind: c.kind, parentId: c.parent_id, deleted: !!c.deleted, names: [c.name] }));
const food = () => categories().find((c) => c.key === 'food')!;
const read = (text: string): CsvOperation[] => {
  const result = parseOperationsCsv(text, categories(), existingSignatures(sql));
  if ('error' in result) throw new Error(result.error);
  return result.operations;
};
const count = (where: string) => (db.prepare(`SELECT count(*) n FROM ${where}`).get() as { n: number }).n;
const FILE = (name: string) => `Дата;Тип;Сумма;Категория;Где;Комментарий;Теги;Позиция;Операция\n2026-10-10 10:00:00;Расход;100,00;${name};Magnum;чек;а;хлеб;7\n2026-10-10 10:00:00;Расход;50,00;${name};Magnum;чек;б;сыр;7\n2026-10-11;Расход;30;${name};;;;;\n2026-10-11;Расход;30;${name};;;;;\n`;

describe('import into the database', () => {
  it('writes operations with their items, tags and a source of its own', () => {
    expect(writeCsvImport(sql, read(FILE(food().names[0])))).toBe(3);
    expect(countImported(sql, 'csv')).toBe(3);
    expect(count("items i JOIN transactions t ON t.id = i.transaction_id WHERE t.source = 'csv'")).toBe(4);
    expect(db.prepare("SELECT total, store_name AS store FROM transactions WHERE note = 'чек'").get()).toEqual({ total: 15000, store: 'Magnum' });
    expect(db.prepare("SELECT tags FROM items WHERE name = 'сыр'").get()).toEqual({ tags: '["б"]' });
  });

  it('a file read twice adds nothing', () => {
    const text = FILE(food().names[0]);
    writeCsvImport(sql, read(text));
    expect(read(text)).toHaveLength(0);
  });

  it('what it exports reads back as the same operations', () => {
    writeCsvImport(sql, read(FILE(food().names[0])));
    const rows = readCsvExport(sql, (id) => ({ category: categories().find((c) => c.id === id)?.names[0] ?? '', subcategory: '' }));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ sum: 10000, place: 'Magnum', tags: ['а'] });
    for (const lang of ['ru', 'en'] as const) expect(read(operationsToCsv(rows, lang))).toHaveLength(0);
  });

  it('a receipt without items yet is one «waiting» row with its QR total, and reads back as nothing new (R16)', () => {
    const add = (status: string, lastError: string | null, total: number, fiscal: string) =>
      db
        .prepare("INSERT INTO transactions (kind, source, status, occurred_at, total, last_error, kkm_id, fiscal_id) VALUES ('expense', 'qr', ?, '2026-10-12T12:00:00', ?, ?, 'K', ?)")
        .run(status, total, lastError, fiscal);
    add('pending', null, 300000, '1');
    add('error', 'unsupportedHost|consumer.example-ofd.kz', 530000, '2');
    add('error', 'notReceipt', 999900, '3');
    const rows = readCsvExport(sql, () => ({ category: '', subcategory: '' }));
    expect(rows.filter((r) => r.waiting).map((r) => r.sum)).toEqual([300000, 530000]);
    const text = operationsToCsv(rows, 'ru');
    expect(text).toContain('Ждёт чек');
    expect(text).not.toContain('9999');
    expect(read(text)).toHaveLength(0);
  });
});

describe('categories the file brings', () => {
  const FOREIGN = 'Дата;Сумма;Категория;Подкатегория\n2026-02-01;1;Своё;Подсвоё\n2026-02-02;2;своё;подсвоё \n2026-02-03;3;Своё;\n';

  it('makes each once, a subcategory under its section with its icon', () => {
    writeCsvImport(sql, read(FOREIGN));
    expect(count("categories WHERE name = 'Своё'")).toBe(1);
    expect(count("categories WHERE name = 'Подсвоё'")).toBe(1);
    expect(db.prepare("SELECT p.name AS parent, c.icon, c.from_import AS made FROM categories c JOIN categories p ON p.id = c.parent_id WHERE c.name = 'Подсвоё'").get()).toEqual({ parent: 'Своё', icon: '📁', made: 1 });
  });

  it('undoing the import takes them away with its operations', () => {
    writeCsvImport(sql, read(FOREIGN));
    deleteCsvImport(sql);
    expect(countImported(sql, 'csv')).toBe(0);
    expect(count('categories WHERE from_import = 1')).toBe(0);
    expect(count('categories WHERE key IS NOT NULL')).toBeGreaterThan(0);
  });

  it('keeps one that something else uses by now, with its section', () => {
    writeCsvImport(sql, read(FOREIGN));
    const sub = db.prepare("SELECT id FROM categories WHERE name = 'Подсвоё'").get() as { id: number };
    const tx = Number(db.prepare("INSERT INTO transactions (kind, source, status, total, occurred_at) VALUES ('expense', 'manual', 'ok', 100, '2026-03-01T10:00:00')").run().lastInsertRowid);
    db.prepare('INSERT INTO items (transaction_id, name, price, sum, category_id) VALUES (?, ?, 100, 100, ?)').run(tx, '', sub.id);
    deleteCsvImport(sql);
    expect(count("categories WHERE name IN ('Своё', 'Подсвоё')")).toBe(2);
    expect(count("items WHERE category_id IS NOT NULL")).toBe(1);
  });

  it('a subcategory made under a built-in section goes alone', () => {
    writeCsvImport(sql, read(`Дата;Сумма;Категория;Подкатегория\n2026-02-01;1;${food().names[0]};Обеды\n`));
    deleteCsvImport(sql);
    expect(count("categories WHERE name = 'Обеды'")).toBe(0);
    expect(count("categories WHERE key = 'food'")).toBe(1);
  });
});
