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
import { arrivedReceipt, isSupportedQr, resolveReceipt } from './repo';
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

/** ask: a receipt entered by hand whose OFD receipt came — the banner asks whether to replace the lines */
export type Resolved = { id: number; store: string | null; items: number; ask?: boolean };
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
      const tx = db.select().from(transactions).where(eq(transactions.id, id)).get();
      // entered by hand: OFD's receipt waits for the user's word, the banner asks (wave 15)
      const arrived = tx?.arrival === 'ask' ? arrivedReceipt(tx) : null;
      if (arrived) setResolved({ id, store: tx?.storeName ?? arrived.storeName, items: arrived.items.length, ask: true });
      else if (!tx?.arrival) {
        const n = db.select({ n: count() }).from(items).where(eq(items.transactionId, id)).get()?.n ?? 0;
        setResolved({ id, store: tx?.storeName ?? null, items: n });
      }
    }
    return res.ok;
  } finally {
    setChecking(id, false);
  }
}

/**
 * After this many days a receipt OFD never gave is not asked any more, not even by «Перепроверить сейчас»:
 * a cash register offline must send its receipts within 72 hours, two weeks is plenty. Its own screen can
 * still ask. Without this limit the list only grew, and «Перепроверить» took longer every month (R13).
 */
export const GIVE_UP_DAYS = 14;
/** How many receipts are asked at once. */
const AT_ONCE = 3;

const giveUpSince = () => toLocalIso(new Date(Date.now() - GIVE_UP_DAYS * 86_400_000));

/** Receipts to ask OFD about: waiting ones and late ones already entered by hand (they keep their QR link). */
function dueReceipts({ minIntervalMs, all }: { minIntervalMs: number; all: boolean }) {
  const threshold = toLocalIso(new Date(Date.now() - minIntervalMs));
  return (
    db
      .select({ id: transactions.id, qrUrl: transactions.qrUrl })
      .from(transactions)
      .where(
        and(
          // one entered by hand whose answer already came waits for the user's word, not for OFD (wave 15)
          or(eq(transactions.status, 'pending'), and(eq(transactions.source, 'manual'), isNotNull(transactions.qrUrl), isNull(transactions.arrival))),
          gte(transactions.occurredAt, all ? giveUpSince() : autoSince()),
          or(isNull(transactions.lastAttemptAt), lt(transactions.lastAttemptAt, threshold)),
        ),
      )
      .all()
      // a receipt of an OFD the app cannot ask (entered by hand since) has nobody to ask
      .filter((r) => r.qrUrl && isSupportedQr(r.qrUrl))
  );
}

/** How many receipts «Перепроверить сейчас» would ask about. */
export const countRecheckable = () => dueReceipts({ minIntervalMs: 0, all: true }).length;

/**
 * Checks receipts not asked about in the last `minIntervalMs`, a few at a time: the last AUTO_DAYS
 * (on open, while open, pull to refresh) or, with `all`, the last GIVE_UP_DAYS («Перепроверить сейчас»).
 */
export async function checkPending({ minIntervalMs = 60_000, all = false } = {}) {
  const queue = dueReceipts({ minIntervalMs, all }).map((r) => r.id);
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) await checkReceipt(id);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}
