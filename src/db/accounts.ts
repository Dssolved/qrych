// Accounts (wave 11, docs/ACCOUNTS.md): the list in Settings, their balances, the main one.
import { and, asc, desc, eq, gt, inArray, isNull, max, or, sql } from 'drizzle-orm';

import { toLocalIso } from '@/lib/dates';
import { effectiveRate, monthInterest } from '@/lib/deposit';

import { counted, itemPaid } from './analytics';
import { db } from './client';
import { ON_DEMAND_KEYS } from './defaultCategories';
import { type Account, type AccountType, accounts, bankNotifications, categories, items, type Transaction, transactions } from './schema';

export type AccountDraft = {
  name: string;
  icon: string;
  type: AccountType;
  /** tiyn, now */
  openingBalance: number;
  rate: number | null;
  spendable: boolean;
  kaspiNumber: string | null;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Active ones in their order, then the archived. */
export const listAccounts = (): Account[] => db.select().from(accounts).orderBy(asc(accounts.archived), asc(accounts.sortOrder), asc(accounts.id)).all();

/**
 * What is on each account now: the balance typed in, plus every counted operation with it after that moment —
 * income in, expense out (a refund, a negative expense, comes back), a transfer out of one and into the other.
 * Operations before the moment are already in the typed number.
 */
export function accountBalances(): Map<number, number> {
  const rows = db
    .select({
      id: accounts.id,
      delta: sql<number>`coalesce(sum(CASE WHEN ${transactions.toAccountId} = ${accounts.id} THEN ${transactions.total}
        WHEN ${transactions.kind} = 'income' THEN ${transactions.total} ELSE -${transactions.total} END), 0)`,
    })
    .from(accounts)
    .leftJoin(
      transactions,
      and(or(eq(transactions.accountId, accounts.id), eq(transactions.toAccountId, accounts.id)), gt(transactions.occurredAt, accounts.openedAt), counted),
    )
    .groupBy(accounts.id)
    .all();
  const opening = new Map(listAccounts().map((a) => [a.id, a.openingBalance]));
  return new Map(rows.map((r) => [r.id, (opening.get(r.id) ?? 0) + r.delta]));
}

/** Operations and transfers with the account, at any date: what deleting it touches. */
export const accountOperations = (id: number) =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(transactions)
    .where(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)))
    .get()?.n ?? 0;

/** Operations with the account after its balance was typed in: while there are none, the number can simply be typed again. */
export const accountMovements = (id: number) =>
  db
    .select({ n: sql<number>`count(*)` })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, id))
    .where(and(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)), gt(transactions.occurredAt, accounts.openedAt), counted))
    .get()?.n ?? 0;

const cleanNumber = (value: string | null) => value?.trim().toUpperCase() || null;

/** The main account goes into new operations: while there are active accounts, one of them is main. */
function keepMain(t: Tx) {
  const main = t.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.main, true), eq(accounts.archived, false))).get();
  if (main) return;
  const first = t.select({ id: accounts.id }).from(accounts).where(eq(accounts.archived, false)).orderBy(asc(accounts.sortOrder), asc(accounts.id)).get();
  t.update(accounts).set({ main: false }).where(eq(accounts.main, true)).run();
  if (first) t.update(accounts).set({ main: true }).where(eq(accounts.id, first.id)).run();
}

/** A new account at the end of the list; the first one becomes main. */
export function createAccount(draft: AccountDraft): number {
  let id = 0;
  db.transaction((t) => {
    const last = t.select({ v: max(accounts.sortOrder) }).from(accounts).get()?.v;
    const row = t
      .insert(accounts)
      .values({
        name: draft.name.trim(),
        icon: draft.icon,
        type: draft.type,
        openingBalance: draft.openingBalance,
        openedAt: toLocalIso(new Date()),
        rate: draft.rate,
        spendable: draft.spendable,
        kaspiNumber: cleanNumber(draft.kaspiNumber),
        sortOrder: (last ?? -1) + 1,
      })
      .returning({ id: accounts.id })
      .get();
    id = row.id;
    keepMain(t);
  });
  return id;
}

export function updateAccount(id: number, patch: Partial<Pick<Account, 'name' | 'icon' | 'type' | 'rate' | 'spendable' | 'kaspiNumber'>>) {
  const values = { ...patch };
  if (values.name !== undefined) values.name = values.name.trim();
  if (values.kaspiNumber !== undefined) values.kaspiNumber = cleanNumber(values.kaspiNumber);
  db.update(accounts).set(values).where(eq(accounts.id, id)).run();
}

/** The balance typed again: it is what is there now, so it counts from now. */
export function setOpeningBalance(id: number, tiyn: number) {
  db.update(accounts).set({ openingBalance: tiyn, openedAt: toLocalIso(new Date()) }).where(eq(accounts.id, id)).run();
}

export function setMainAccount(id: number) {
  db.transaction((t) => {
    t.update(accounts).set({ main: false }).where(eq(accounts.main, true)).run();
    t.update(accounts).set({ main: true }).where(eq(accounts.id, id)).run();
  });
}

/** An archived account is gone from choice, stays in history; the main one hands «main» to the first active. */
export function setAccountArchived(id: number, archived: boolean) {
  db.transaction((t) => {
    t.update(accounts).set(archived ? { archived, main: false } : { archived }).where(eq(accounts.id, id)).run();
    keepMain(t);
  });
}

export function reorderAccounts(ids: number[]) {
  db.transaction((t) => {
    ids.forEach((id, i) => t.update(accounts).set({ sortOrder: i }).where(eq(accounts.id, id)).run());
  });
}

/**
 * Deletes the account. moveTo: its operations and its side of transfers go to that account; null: they stay
 * without an account (the database empties the side). A transfer left with the same account on both sides, or
 * with none, moves nothing any more and goes too.
 */
export function deleteAccount(id: number, moveTo: number | null) {
  db.transaction((t) => {
    if (moveTo != null && moveTo !== id) {
      t.update(transactions).set({ accountId: moveTo }).where(eq(transactions.accountId, id)).run();
      t.update(transactions).set({ toAccountId: moveTo }).where(eq(transactions.toAccountId, id)).run();
    }
    t.delete(accounts).where(eq(accounts.id, id)).run();
    t.delete(transactions)
      .where(
        and(
          eq(transactions.kind, 'transfer'),
          or(and(isNull(transactions.accountId), isNull(transactions.toAccountId)), eq(transactions.accountId, transactions.toAccountId)),
        ),
      )
      .run();
    keepMain(t);
  });
}

// ---------- the account of an operation (step 3) ----------

/** Can money be spent from it: a deposit one can't withdraw from is not offered for expenses. */
const spendsFrom = (a: Account) => a.type !== 'deposit' || a.spendable;

/** Accounts offered in an operation of this kind; the one it has now stays offered whatever it is. */
export function pickableAccounts(kind: 'expense' | 'income', current: number | null = null): Account[] {
  return listAccounts().filter((a) => a.id === current || (!a.archived && (kind === 'income' || spendsFrom(a))));
}

/** What a new operation gets by itself: the main account, or for an expense the first that can be spent from when the main can't. */
export function defaultAccountId(kind: 'expense' | 'income'): number | null {
  const active = listAccounts().filter((a) => !a.archived);
  const main = active.find((a) => a.main);
  if (main && (kind === 'income' || spendsFrom(main))) return main.id;
  return active.find(spendsFrom)?.id ?? null;
}

/** Where a receipt paid in cash goes: the first cash account, if there is one. */
export const cashAccountId = () => listAccounts().find((a) => !a.archived && a.type === 'cash')?.id ?? null;

/**
 * The account of a Kaspi push: deposit interest goes to the deposit with that number («D-003»), the rest to the
 * account Kaspi Gold's pushes belong to; with neither, the default one.
 */
export function pushAccountId(kind: 'expense' | 'income', depositNumber: string | null): number | null {
  const active = listAccounts().filter((a) => !a.archived);
  const byNumber = depositNumber ? active.find((a) => a.kaspiNumber === depositNumber.toUpperCase()) : undefined;
  if (byNumber) return byNumber.id;
  if (!depositNumber) {
    const gold = active.find((a) => a.kaspiGold);
    if (gold) return gold.id;
  }
  return defaultAccountId(kind);
}

/** The account of an operation changed by hand (none = it moves no balance). */
export function setTransactionAccount(id: number, accountId: number | null) {
  db.update(transactions).set({ accountId }).where(eq(transactions.id, id)).run();
}

// ---------- the accounts screen (step 4) ----------

/** What is on all accounts together, archived ones included: money does not vanish when an account leaves the choice. */
export function accountsTotal(): number {
  let total = 0;
  for (const balance of accountBalances().values()) total += balance;
  return total;
}

/** How an operation moved this account: + came in (income, a transfer to it), − went out (an expense, a transfer from it). */
export const accountDelta = (tx: Pick<Transaction, 'kind' | 'total' | 'toAccountId'>, accountId: number) =>
  tx.toAccountId === accountId || tx.kind === 'income' ? tx.total : -tx.total;

/** Every operation with the account, newest first, and its items' sums by category for the list's lines. */
export function accountHistory(id: number) {
  const txs = db
    .select()
    .from(transactions)
    .where(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)))
    .orderBy(desc(transactions.occurredAt), desc(transactions.id))
    .all();
  const ids = txs.map((t) => t.id);
  const sums = ids.length
    ? db
        .select({ transactionId: items.transactionId, categoryId: items.categoryId, sum: itemPaid, tags: items.tags })
        .from(items)
        .where(inArray(items.transactionId, ids))
        .all()
    : [];
  return { txs, sums };
}

// ---------- transfers (step 5) ----------

export type TransferInput = {
  /** none: «не из счетов» — money from a bank or a wallet the app does not keep */
  from: number | null;
  to: number | null;
  /** tiyn, > 0 */
  amount: number;
  occurredAt: string;
  note: string | null;
};

/** A transfer moves money and nothing else: both sides set and different, or one of them «не из счетов». */
export const transferReady = (input: TransferInput) => input.amount > 0 && (input.from != null || input.to != null) && input.from !== input.to;

/**
 * Writes a transfer, new or edited: an operation of kind «transfer» with no items, so no stats see it. pushId: the
 * Kaspi push it was told from («Свой перевод» in the Inbox) — the push is done and points at it, as a recorded one.
 */
export function saveTransfer(input: TransferInput, id?: number, pushId?: number): number {
  if (!transferReady(input)) throw new Error('not a transfer');
  const values = {
    kind: 'transfer' as const,
    status: 'ok' as const,
    total: input.amount,
    accountId: input.from,
    toAccountId: input.to,
    occurredAt: input.occurredAt,
    note: input.note?.trim() || null,
  };
  return db.transaction((t) => {
    const txId = id
      ? (t.update(transactions).set(values).where(eq(transactions.id, id)).run(), id)
      : t
          .insert(transactions)
          .values({ ...values, source: pushId != null ? 'kaspi' : 'manual' })
          .returning({ id: transactions.id })
          .get().id;
    if (pushId != null) t.update(bankNotifications).set({ state: 'done', transactionId: txId }).where(eq(bankNotifications.id, pushId)).run();
    return txId;
  });
}

// ---------- «Поправить остаток» (step 6) ----------

/** The built-in «Не записано» of each kind: where a balance's correction goes. */
export const UNRECORDED_KEYS = ON_DEMAND_KEYS.unrecorded;

type Tx2 = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * «Не записано», made at the first correction and not before (who keeps no accounts never sees it). Archived from
 * the start: nothing is put there by hand, so it stays out of the pickers, and is seen in history and stats as any
 * archived category. One deleted (a reset of categories) comes back.
 */
function unrecordedCategory(t: Tx2, kind: 'expense' | 'income'): number {
  const key = UNRECORDED_KEYS[kind];
  const found = t.select({ id: categories.id, deleted: categories.deleted }).from(categories).where(eq(categories.key, key)).get();
  if (found) {
    if (found.deleted) t.update(categories).set({ deleted: false }).where(eq(categories.id, found.id)).run();
    return found.id;
  }
  const last = t.select({ v: max(categories.sortOrder) }).from(categories).where(and(eq(categories.kind, kind), isNull(categories.parentId))).get()?.v;
  return t
    .insert(categories)
    .values({ key, kind, name: 'Unrecorded', icon: '❔', sortOrder: (last ?? -1) + 1, archived: true })
    .returning({ id: categories.id })
    .get().id;
}

/**
 * The real balance typed in: the difference becomes an operation in «Не записано» on this account, now — less than
 * the app thought is an expense (what went unrecorded), more is income. Seen in the stats on purpose: a month's total
 * would be off by it otherwise. Returns the operation and the difference, or null when there is none.
 */
export function adjustBalance(accountId: number, actual: number): { id: number; diff: number } | null {
  const diff = actual - (accountBalances().get(accountId) ?? 0);
  if (diff === 0) return null;
  const kind = diff < 0 ? ('expense' as const) : ('income' as const);
  const amount = Math.abs(diff);
  const id = db.transaction((t) => {
    const categoryId = unrecordedCategory(t, kind);
    const txId = t
      .insert(transactions)
      .values({ kind, source: 'adjust', status: 'ok', occurredAt: toLocalIso(new Date()), total: amount, accountId })
      .returning({ id: transactions.id })
      .get().id;
    t.insert(items).values({ transactionId: txId, position: 0, name: '', price: amount, sum: amount, categoryId, categorySource: 'user' }).run();
    return txId;
  });
  return { id, diff };
}

// ---------- the deposit (step 7) ----------

/** The interest written to a deposit: its income in the built-in «Депозит» (pushes write it there by themselves). */
const interestOf = (id: number) =>
  db
    .select({ at: transactions.occurredAt, sum: sql<number>`sum(${itemPaid})` })
    .from(transactions)
    .innerJoin(items, eq(items.transactionId, transactions.id))
    .innerJoin(categories, eq(categories.id, items.categoryId))
    .where(and(eq(transactions.accountId, id), eq(transactions.kind, 'income'), eq(categories.key, 'income.deposit'), counted))
    .groupBy(transactions.id)
    .orderBy(desc(transactions.occurredAt))
    .all();

export type DepositSummary = {
  /** this month */
  month: string;
  /** ≈ what this month brings, null without a rate */
  forecast: number | null;
  /** the last interest that came: when, how much, for which month (the one before it came), and our count for that month — only when the account was kept all that month */
  last: { at: string; amount: number; month: string; counted: number | null } | null;
  /** interest this calendar year */
  year: number;
  rate: number | null;
  effective: number | null;
};

/** The deposit's interest: the forecast for this month by Kaspi's rule, the last real accrual, the year's sum, the rates. */
export function depositSummary(id: number, now = new Date()): DepositSummary | null {
  const account = listAccounts().find((a) => a.id === id);
  if (!account || account.type !== 'deposit') return null;
  const month = toLocalIso(now).slice(0, 7);
  const balanceNow = accountBalances().get(id) ?? 0;
  // every operation, those before the typed balance too: walking back from now they say what was there on a day
  const moves = db
    .select({ at: transactions.occurredAt, kind: transactions.kind, total: transactions.total, toAccountId: transactions.toAccountId })
    .from(transactions)
    .where(and(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)), counted))
    .all()
    .map((tx) => ({ at: tx.at, delta: accountDelta(tx, id) }));
  const rate = account.rate;

  const paid = interestOf(id);
  const lastRow = paid[0];
  let last: DepositSummary['last'] = null;
  if (lastRow) {
    const [y, m] = lastRow.at.slice(0, 7).split('-').map(Number);
    const forMonth = toLocalIso(new Date(y, m - 2, 1)).slice(0, 7);
    // Kaspi counts a day by its end: kept from the 1st is kept all through. A month that was not is a guess from history the app may not have: no comparison
    const kept = account.openedAt <= `${forMonth}-01T23:59:59`;
    last = { at: lastRow.at, amount: lastRow.sum, month: forMonth, counted: rate != null && kept ? monthInterest(forMonth, rate, balanceNow, moves) : null };
  }
  const yearStart = `${month.slice(0, 4)}-01-01T00:00:00`;
  return {
    month,
    forecast: rate != null ? monthInterest(month, rate, balanceNow, moves) : null,
    last,
    year: paid.filter((p) => p.at >= yearStart).reduce((sum, p) => sum + p.sum, 0),
    rate,
    effective: rate != null ? effectiveRate(rate) : null,
  };
}
