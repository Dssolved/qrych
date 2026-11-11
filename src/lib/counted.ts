// What counts in the totals of the list and the stats: one rule for both (they had two, and they drifted
// apart — R6 of the 2026-11-10 audit). Pure, so the SQL side in db/analytics.ts reads the same constants.
import type { Transaction } from '@/db/schema';

/**
 * Receipts that did not load but whose amount is known exactly, from the fiscal QR: an OFD this version
 * cannot ask yet (`unsupportedHost|<host>`) and an answer it could not read (`badFormat`). The money was
 * spent, so they count (DECISIONS «Чек незнакомого ОФД — в итогах»). Other failed receipts (not a receipt,
 * no data) stay out and are shown muted.
 */
export const COUNTED_ERROR_PREFIXES = ['unsupportedHost|', 'badFormat'] as const;

/** A failed receipt that still counts: its amount from the QR is real. */
export const isCountedError = (tx: Pick<Transaction, 'status' | 'lastError'>) =>
  tx.status === 'error' && COUNTED_ERROR_PREFIXES.some((p) => tx.lastError?.startsWith(p) ?? false);

/** Whether a transaction counts in the totals: loaded, waiting for OFD (its total is from the QR), or a counted error. */
export const countsInTotals = (tx: Pick<Transaction, 'status' | 'lastError'>) => tx.status === 'ok' || tx.status === 'pending' || isCountedError(tx);
