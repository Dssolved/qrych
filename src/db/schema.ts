import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

import type { Adjustment } from '@/lib/adjust';
import type { ProductType } from '@/lib/productTypes';

// Money is stored as integer tiyn (1 ₸ = 100 tiyn) to avoid float rounding.
// Dates are local wall-clock ISO strings ("2026-10-30T17:08:42"), the same as on the receipt,
// so month filters are plain string prefixes and there is no timezone shifting.

export type Kind = 'expense' | 'income';
/** an operation's kind: a transfer moves money between accounts and is neither spent nor earned (docs/ACCOUNTS.md) */
export type TxKind = Kind | 'transfer';
/** Expense or income, for screens of a spending or an earning: a transfer has a screen of its own and never comes to them. */
export const spendKind = (kind: TxKind): Kind => (kind === 'income' ? 'income' : 'expense');
/** card: a card or a bank account; cash: cash receipts go here by themselves; deposit: interest, forecast, check by push */
export type AccountType = 'card' | 'cash' | 'deposit';
/** mm: imported from Money Manager (DECISIONS «Импорт из Money Manager») */
/** group: a named group of other operations, which point at it with parent_id */
/** kaspi: a Kaspi push confirmed in the Inbox (DECISIONS «Пуши Kaspi: Входящие, всё с подтверждением») */
/** adjust: «Поправить остаток» — the difference between an account's real balance and the app's (wave 11) */
export type TxSource = 'manual' | 'qr' | 'mm' | 'csv' | 'group' | 'kaspi' | 'adjust';
export type TxStatus = 'ok' | 'pending' | 'error';
export type Arrival = 'ask' | 'kept';

/** Shown as a receipt: one from OFD, or one OFD did not give, laid out by hand from its QR (wave 15). */
export const showsAsReceipt = (tx: { source: TxSource; qrUrl?: string | null }) => tx.source === 'qr' || (tx.source === 'manual' && !!tx.qrUrl);
/** user: picked by hand; rule: learned from an earlier pick; store: whole-store rule; dict: keyword guess */
/** import: set by the Money Manager import's mapping; never re-guessed */
/** catalog: the type the national catalog gave, through its default category or the user's type rule */
// 'receipt': the whole receipt was put into one category («Всё в одну категорию»); nothing is learned from it,
// and «Разложить по товарам» gives its items back to the guessing
// similar: like a product the person taught (src/lib/similar.ts)
export type CategorySource = 'user' | 'rule' | 'store' | 'dict' | 'import' | 'catalog' | 'receipt' | 'similar';

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id),
  kind: text('kind').$type<Kind>().notNull(),
  // built-in categories have a key: their name is translated and the keyword dictionary targets it;
  // user-created ones have key = null and show `name` as is
  key: text('key').unique(),
  name: text('name').notNull(),
  // a built-in category the user renamed: shows `name` instead of the translation, keeps its key
  renamed: integer('renamed', { mode: 'boolean' }).notNull().default(false),
  icon: text('icon').notNull().default(''),
  // palette color key (`food`, `income.salary`...) chosen for a top-level category; null = by its own key
  color: text('color'),
  sortOrder: integer('sort_order').notNull().default(0),
  // hidden from pickers and auto-categorization, still shown in history and stats
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  // an expense the user barely controls (rent, subscriptions): stats split spending into
  // fixed («обязательные») or everyday: a fixed section makes all its subcategories fixed, otherwise each
  // subcategory has its own mark (DECISIONS «Обязательные подкатегории», 2026-11-10)
  fixed: integer('fixed', { mode: 'boolean' }).notNull().default(false),
  // deleted by the user while operations still point at it: gone from pickers and management,
  // its name and icon stay in history and stats
  deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
  // made by a file import: undoing the import takes it away, if nothing else came to use it
  fromImport: integer('from_import', { mode: 'boolean' }).notNull().default(false),
});

// Where money is (wave 11, docs/ACCOUNTS.md). Optional: with no accounts the app shows none of it.
// The balance is opening_balance as of opened_at plus the operations with this account after that moment:
// the number typed in already holds everything before it.
export const accounts = sqliteTable(
  'accounts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    icon: text('icon').notNull().default(''),
    type: text('type').$type<AccountType>().notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    // put into new operations by itself; one at most (the index below)
    main: integer('main', { mode: 'boolean' }).notNull().default(false),
    // tiyn, as of opened_at (a local wall-clock ISO string, like operations' dates)
    openingBalance: integer('opening_balance').notNull().default(0),
    openedAt: text('opened_at').notNull(),
    // a deposit's nominal yearly rate in hundredths of a percent: 14,1% = 1410; Kaspi changes it, the person types it
    rate: integer('rate'),
    // a deposit money is spent from (Kaspi's «съёмный»); one that is not is not offered for expenses
    spendable: integer('spendable', { mode: 'boolean' }).notNull().default(true),
    // the deposit's number in Kaspi's pushes («D-003»): interest and balances from them go to this account
    kaspiNumber: text('kaspi_number'),
    // the account Kaspi Gold's pushes («Доступно: …») check
    kaspiGold: integer('kaspi_gold', { mode: 'boolean' }).notNull().default(false),
    // gone from pickers, kept in history and in the total
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().default(sql`(datetime('now', 'localtime'))`),
  },
  (t) => [uniqueIndex('accounts_main_uq').on(t.main).where(sql`${t.main} = 1`)],
);

// One transaction = one purchase (a receipt or a manual entry).
// The amount is split into items, each with its own category; analytics always sums items.
export const transactions = sqliteTable(
  'transactions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind').$type<TxKind>().notNull(),
    source: text('source').$type<TxSource>().notNull(),
    status: text('status').$type<TxStatus>().notNull().default('ok'),
    occurredAt: text('occurred_at').notNull(),
    total: integer('total').notNull(),
    note: text('note'),
    storeName: text('store_name'),
    storeBin: text('store_bin'),
    storeAddress: text('store_address'),
    // who an income came from: not a store, so it stays out of store stats and suggestions
    counterparty: text('counterparty'),
    // a group's own fields: its required name, the places of its operations, and the link from them to it
    title: text('title'),
    places: text('places', { mode: 'json' }).$type<string[]>(),
    parentId: integer('parent_id').references((): AnySQLiteColumn => transactions.id, { onDelete: 'set null' }),
    // money given back for a purchase (a friend's share, a cancelled payment): an expense with a negative
    // total in the purchase's categories, so the spending is what was really spent; goes with the purchase
    refundOf: integer('refund_of').references((): AnySQLiteColumn => transactions.id, { onDelete: 'cascade' }),
    // the account the money left (expense, transfer) or came to (income); none = it moves no balance.
    // A transfer has no items: account_id is where from, to_account_id where to; one side may be none
    // («не из счетов»), and a deleted account leaves its side empty
    accountId: integer('account_id').references((): AnySQLiteColumn => accounts.id, { onDelete: 'set null' }),
    toAccountId: integer('to_account_id').references((): AnySQLiteColumn => accounts.id, { onDelete: 'set null' }),
    // receipt-only fields
    qrUrl: text('qr_url'),
    kkmId: text('kkm_id'),
    fiscalId: text('fiscal_id'),
    rawJson: text('raw_json'),
    /**
     * A receipt entered by hand whose OFD answer came later (wave 15): kept in raw_json, not applied. 'ask' — the
     * user has not decided yet (a mark in the list, the question on its screen); 'kept' — «Оставить моё», the answer
     * stays so «Заменить на чек» still works. Null otherwise.
     */
    arrival: text('arrival').$type<Arrival>(),
    lastError: text('last_error'),
    attempts: integer('attempts').notNull().default(0),
    lastAttemptAt: text('last_attempt_at'),
    // id in the source it was imported from (Money Manager's uid): a second import skips it
    externalId: text('external_id'),
    createdAt: text('created_at').notNull().default(sql`(datetime('now', 'localtime'))`),
  },
  (t) => [
    index('transactions_occurred_at_idx').on(t.occurredAt),
    index('transactions_parent_idx').on(t.parentId),
    index('transactions_account_idx').on(t.accountId),
    index('transactions_to_account_idx').on(t.toAccountId),
    uniqueIndex('transactions_receipt_uq').on(t.kkmId, t.fiscalId),
    // partial: only imported rows have it, and queries by source alone must not pick this index
    uniqueIndex('transactions_external_uq').on(t.source, t.externalId).where(sql`${t.externalId} IS NOT NULL`),
  ],
);

export const items = sqliteTable(
  'items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    transactionId: integer('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    name: text('name').notNull(),
    nameRaw: text('name_raw'),
    brand: text('brand'),
    ntin: text('ntin'),
    quantity: real('quantity').notNull().default(1),
    unit: text('unit'),
    price: integer('price').notNull(),
    sum: integer('sum').notNull(),
    // the item's share of the receipt's discounts, markups and rounding (lib/adjust.ts): paid = sum + adjust;
    // a receipt's total is what its items were paid. adjust is their sum, kept for the stats' SQL
    adjust: integer('adjust').notNull().default(0),
    adjustments: text('adjustments', { mode: 'json' }).$type<Adjustment[]>(),
    categoryId: integer('category_id').references(() => categories.id),
    categorySource: text('category_source').$type<CategorySource>(),
    // on the smallest unit, like a category: a receipt's tag covers what it was put on, not the whole sum
    tags: text('tags', { mode: 'json' }).$type<string[]>(),
    // what the product is (src/lib/productTypes.ts): from the national catalog or the dictionary
    type: text('type').$type<ProductType>(),
  },
  (t) => [
    index('items_transaction_idx').on(t.transactionId),
    index('items_category_idx').on(t.categoryId),
  ],
);

// The national catalog's cards of products bought, by NTIN: a cache, so each product is asked once
// (DECISIONS «Автокатегории: Нацкаталог и типы товара»). missing: the catalog has no such product;
// error: it did not answer, asked again after a pause that grows with attempts; user: the user said what
// it is (key `name:<raw line>` for items without an NTIN), never asked again.
export const products = sqliteTable('products', {
  ntin: text('ntin').primaryKey(),
  name: text('name'),
  tnved: text('tnved'),
  categories: text('categories', { mode: 'json' }).$type<string[]>(),
  type: text('type').$type<ProductType>(),
  status: text('status').$type<'found' | 'missing' | 'error' | 'user'>().notNull(),
  attempts: integer('attempts').notNull().default(0),
  checkedAt: text('checked_at').notNull(),
});

// Learned "product -> category" mapping. key is `ntin:<code>` or `name:<normalized name>`.
export const categoryRules = sqliteTable('category_rules', {
  key: text('key').primaryKey(),
  categoryId: integer('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'cascade' }),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now', 'localtime'))`),
});

// User-facing store names by BIN: receipts carry legal names like `ТОО "СКИФ ТРЕЙД"` for Small.
export const merchants = sqliteTable('merchants', {
  bin: text('bin').primaryKey(),
  name: text('name').notNull(),
});

// Bank notifications (Kaspi) collected as they are, to learn their formats before turning them into entries.
export const bankNotifications = sqliteTable('bank_notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // the same notification can be delivered twice (on post and when access is granted)
  uid: text('uid').notNull().unique(),
  package: text('package').notNull(),
  postedAt: text('posted_at').notNull(),
  title: text('title'),
  text: text('text'),
  bigText: text('big_text'),
  // EXTRA_TEXT_LINES of inbox-style notifications, JSON array
  lines: text('lines'),
  subText: text('sub_text'),
  // new: waits in the Inbox (if it says anything about money); done: turned into an operation (transactionId);
  // skipped: the user said no; old: collected before the Inbox existed, never shown there
  state: text('state').$type<'new' | 'done' | 'skipped' | 'old'>().notNull().default('new'),
  transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  createdAt: text('created_at').notNull().default(sql`(datetime('now', 'localtime'))`),
});

export type Category = typeof categories.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Item = typeof items.$inferSelect;
export type Product = typeof products.$inferSelect;
