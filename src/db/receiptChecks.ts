// Re-checking receipts OFD did not have yet. No background task: OFD usually gets a receipt within
// minutes and the app is opened later, so checks run when the app opens and while it stays open
// (every 30 s on the receipt's own screen). After AUTO_DAYS the app stops checking by itself.
// A receipt OFD is late with can be entered by hand after MANUAL_AFTER_MIN; it stays linked to its QR
// and is still checked, so if OFD gives it later its items replace the manual entry.
// See DECISIONS → «Проверка ОФД без фона».
import { and, count, eq, gte, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { useSyncExternalStore } from 'react';

import { fromLocalIso, toLocalIso } from '@/lib/dates';

import { db } from './client';
import { isSupportedQr, resolveReceipt } from './repo';
import { items, transactions } from './schema';

export const AUTO_DAYS = 3;
export const MANUAL_AFTER_MIN = 30;

/** Purchases older than this are no longer checked automatically. */
const autoSince = () => toLocalIso(new Date(Date.now() - AUTO_DAYS * 86_400_000));

export const isStale = (occurredAt: string) => fromLocalIso(occurredAt).getTime() < Date.now() - AUTO_DAYS * 86_400_000;

/** Half an hour after the purchase a receipt that has not come probably will not: offer to enter it by hand. */
export const canEnterManually = (occurredAt: string) =>
  fromLocalIso(occurredAt).getTime() < Date.now() - MANUAL_AFTER_MIN * 60_000;

// ---------- which receipts are being checked right now (rows show «Проверяем…») ----------

let checking: ReadonlySet<number> = new Set();
const checkingListeners = new Set<() => void>();
const setChecking = (id: number, on: boolean) => {
  const next = new Set(checking);
  if (on) next.add(id);
  else next.delete(id);
  checking = next;
  checkingListeners.forEach((l) => l());
};

export function useChecking(): ReadonlySet<number> {
  return useSyncExternalStore(
    (l) => {
      checkingListeners.add(l);
      return () => checkingListeners.delete(l);
    },
    () => checking,
  );
}

// ---------- receipts read while the user was elsewhere (the «чек разобран» banner) ----------

export type Resolved = { id: number; store: string | null; items: number };
// several receipts read at once (the app opened after a while) come one after another, not one over another
let resolvedQueue: readonly Resolved[] = [];
const resolvedListeners = new Set<() => void>();
const setQueue = (q: readonly Resolved[]) => {
  resolvedQueue = q;
  resolvedListeners.forEach((l) => l());
};
const setResolved = (r: Resolved) => setQueue([...resolvedQueue.filter((x) => x.id !== r.id), r]);
/** The banner shown now goes; the next one in the queue, if any, comes. */
export const dismissResolved = () => setQueue(resolvedQueue.slice(1));

export function useResolved(): Resolved | null {
  return useSyncExternalStore(
    (l) => {
      resolvedListeners.add(l);
      return () => resolvedListeners.delete(l);
    },
    () => resolvedQueue[0] ?? null,
  );
}

// ---------- the receipt open on screen gets no banner of its own ----------

let viewing: number | null = null;
export const setViewing = (id: number | null) => {
  viewing = id;
};

// ---------- checks ----------

/** QRych Dev only: the next OFD answer comes this much later, to see the waiting states (settings → «scan for pretend»). */
export const devOfd = { delayMs: 0 };

/**
 * Asks OFD for one receipt. `quiet`: the user is looking at this receipt, so no banner.
 * Returns true when the receipt is now loaded.
 */
export async function checkReceipt(id: number, { quiet = false } = {}): Promise<boolean> {
  if (checking.has(id)) return false;
  setChecking(id, true);
  try {
    if (__DEV__ && devOfd.delayMs) {
      const ms = devOfd.delayMs;
      devOfd.delayMs = 0;
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
    const res = await resolveReceipt(id);
    if (res.ok && !quiet && viewing !== id) {
      const tx = db.select({ store: transactions.storeName }).from(transactions).where(eq(transactions.id, id)).get();
      const n = db.select({ n: count() }).from(items).where(eq(items.transactionId, id)).get()?.n ?? 0;
      setResolved({ id, store: tx?.store ?? null, items: n });
    }
    return res.ok;
  } finally {
    setChecking(id, false);
  }
}

/**
 * Checks pending receipts not asked about in the last `minIntervalMs`.
 * `all`: also the ones older than AUTO_DAYS (pull to refresh, «Перепроверить сейчас»).
 */
export async function checkPending({ minIntervalMs = 60_000, all = false } = {}) {
  const threshold = toLocalIso(new Date(Date.now() - minIntervalMs));
  const due = db
    .select({ id: transactions.id, qrUrl: transactions.qrUrl })
    .from(transactions)
    .where(
      and(
        // waiting receipts, and late ones already entered by hand (they keep their QR link)
        or(eq(transactions.status, 'pending'), and(eq(transactions.source, 'manual'), isNotNull(transactions.qrUrl))),
        all ? undefined : gte(transactions.occurredAt, autoSince()),
        or(isNull(transactions.lastAttemptAt), lt(transactions.lastAttemptAt, threshold)),
      ),
    )
    .all();
  // a receipt of an OFD the app cannot ask (entered by hand since) has nobody to ask
  for (const { id, qrUrl } of due) if (qrUrl && isSupportedQr(qrUrl)) await checkReceipt(id);
}
