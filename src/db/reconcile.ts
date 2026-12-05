// Checking accounts against Kaspi's pushes (wave 11, step 8, docs/ACCOUNTS.md «Сверка по пушам»; Android only —
// iPhone can't read other apps' notifications). A push that tells the balance — «На Депозите: …» under interest,
// «Доступно: …» under Kaspi Gold's purchases, cancels and top-ups — is a point to check the account against. Nothing
// is stored: pushes are kept, so the check is worked out from them every time, and works back in time too.
import { and, desc, eq, gt, inArray, or } from 'drizzle-orm';

import { fromLocalIso, toLocalIso } from '@/lib/dates';
import { type KaspiPush, parseKaspiPush } from '@/lib/kaspiPush';
import { getSettings, updateSettings } from '@/lib/settings';

import { accountBalances, accountDelta, listAccounts } from './accounts';
import { counted } from './analytics';
import { db } from './client';
import { type Account, accounts, bankNotifications, transactions } from './schema';

/** Less than a tenge apart is the same: interest comes in tiyn, rounding is not a mismatch. */
const SAME = 100;
/** A receipt of the purchase a push tells about can carry a time a few minutes off the push's. */
const LATE_MS = 10 * 60 * 1000;

type Point = { pushId: number; at: string; bank: number };

/** Pushes already dealt with (written or skipped), newest first, read. Those still in the Inbox are not points yet: their money is not in the app. */
function handledPushes(): { id: number; at: string; push: KaspiPush }[] {
  return db
    .select({ id: bankNotifications.id, at: bankNotifications.postedAt, title: bankNotifications.title, text: bankNotifications.text })
    .from(bankNotifications)
    .where(inArray(bankNotifications.state, ['done', 'skipped']))
    .orderBy(desc(bankNotifications.postedAt), desc(bankNotifications.id))
    .all()
    .map((r) => ({ id: r.id, at: r.at, push: parseKaspiPush(r.title, r.text) }));
}

/** The account's latest point: the interest of its deposit number, or a Kaspi Gold push with «Доступно» for the Gold account. */
function lastPoint(account: Account, pushes: ReturnType<typeof handledPushes>): Point | null {
  for (const { id, at, push } of pushes) {
    if (push.kind === 'interest') {
      if (account.kaspiNumber && push.account?.toUpperCase() === account.kaspiNumber && push.balance != null) return { pushId: id, at, bank: push.balance };
    } else if (account.kaspiGold && (push.kind === 'purchase' || push.kind === 'cancel' || push.kind === 'bank' || push.kind === 'transfer') && push.balance != null) {
      return { pushId: id, at, bank: push.balance };
    }
  }
  return null;
}

const later = (iso: string, ms: number) => toLocalIso(new Date(fromLocalIso(iso).getTime() + ms));

export type Mismatch = {
  accountId: number;
  name: string;
  icon: string;
  pushId: number;
  /** when the push came */
  at: string;
  /** what the bank said then, and what the app had then */
  bank: number;
  ours: number;
  /** bank − app, what is still off now (a correction made since counts) */
  diff: number;
  /** the balance the app should show now: the ready number for «Поправить остаток» */
  expected: number;
};

/**
 * The account checked at its latest point: what the app had then — the typed balance and what moved after it up to
 * the push — against what the bank said. A correction made after the push is the answer to it and counts. Null: no
 * point after the account was started, or it agrees.
 */
function check(account: Account, pushes: ReturnType<typeof handledPushes>, now: Map<number, number>): Mismatch | null {
  const point = lastPoint(account, pushes);
  if (!point || point.at <= account.openedAt) return null;
  const until = later(point.at, LATE_MS);
  const ops = db
    .select({ at: transactions.occurredAt, kind: transactions.kind, total: transactions.total, toAccountId: transactions.toAccountId, source: transactions.source })
    .from(transactions)
    .where(and(or(eq(transactions.accountId, account.id), eq(transactions.toAccountId, account.id)), gt(transactions.occurredAt, account.openedAt), counted))
    .all();
  let ours = account.openingBalance;
  let fixedSince = 0;
  for (const o of ops) {
    const delta = accountDelta(o, account.id);
    if (o.at <= until) ours += delta;
    else if (o.source === 'adjust') fixedSince += delta;
  }
  const diff = point.bank - ours - fixedSince;
  if (Math.abs(diff) < SAME) return null;
  return { accountId: account.id, name: account.name, icon: account.icon, pushId: point.pushId, at: point.at, bank: point.bank, ours, diff, expected: (now.get(account.id) ?? 0) + diff };
}

/** Accounts that don't agree with the bank, but those whose mismatch the user hid (until the next push). */
export function mismatches(): Mismatch[] {
  const pushes = handledPushes();
  const now = accountBalances();
  const hidden = getSettings().reconcileHidden;
  return listAccounts()
    .filter((a) => !a.archived && (a.kaspiNumber || a.kaspiGold))
    .map((a) => check(a, pushes, now))
    .filter((m): m is Mismatch => m != null && hidden[m.accountId] !== m.pushId);
}

export const accountMismatch = (id: number) => mismatches().find((m) => m.accountId === id) ?? null;

/** «Скрыть»: this push's mismatch is not shown again; the next push checks anew. */
export function hideMismatch(m: Pick<Mismatch, 'accountId' | 'pushId'>) {
  updateSettings({ reconcileHidden: { ...getSettings().reconcileHidden, [m.accountId]: m.pushId } });
}

// ---------- which deposit a number is ----------

/**
 * Interest came to a deposit number no account has, and there are deposits without a number: ask which one it is
 * (the number can be typed in the account's settings too). Null when there is nothing to ask.
 */
export function depositToBind(): { number: string; candidates: Account[] } | null {
  const all = listAccounts();
  const candidates = all.filter((a) => !a.archived && a.type === 'deposit' && !a.kaspiNumber);
  if (!candidates.length) return null;
  const known = new Set(all.map((a) => a.kaspiNumber).filter(Boolean));
  const refused = new Set(getSettings().depositNotMine);
  for (const { push } of handledPushes()) {
    if (push.kind !== 'interest' || !push.account) continue;
    const number = push.account.toUpperCase();
    if (!known.has(number) && !refused.has(number)) return { number, candidates };
  }
  return null;
}

/** «Это он»: the deposit takes the number, and the interest already written for it moves onto the deposit. */
export function bindDeposit(accountId: number, number: string) {
  const ids = handledPushes()
    .filter(({ push }) => push.kind === 'interest' && push.account?.toUpperCase() === number)
    .map(({ id }) => id);
  db.transaction((t) => {
    t.update(accounts).set({ kaspiNumber: number }).where(eq(accounts.id, accountId)).run();
    const txIds = ids.length
      ? t.select({ id: bankNotifications.transactionId }).from(bankNotifications).where(inArray(bankNotifications.id, ids)).all().map((r) => r.id).filter((x): x is number => x != null)
      : [];
    if (txIds.length) t.update(transactions).set({ accountId }).where(inArray(transactions.id, txIds)).run();
  });
}

/** «Не мой»: not asked about this number again. */
export const refuseDeposit = (number: string) => updateSettings({ depositNotMine: [...getSettings().depositNotMine, number] });

/** The account Kaspi Gold's pushes go to and are checked against: one at most. */
export function setKaspiGold(accountId: number, on: boolean) {
  db.transaction((t) => {
    if (on) t.update(accounts).set({ kaspiGold: false }).where(eq(accounts.kaspiGold, true)).run();
    t.update(accounts).set({ kaspiGold: on }).where(eq(accounts.id, accountId)).run();
  });
}
