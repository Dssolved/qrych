// Discounts, markups and rounding of a receipt (DECISIONS «Скидки и наценки чека — доли позиций»). An item
// keeps its shelf price in `sum`; what the receipt took off or added on it is its share in `adjustments`,
// and what was paid for it is `sum + adjust`. The rule: a receipt's total is what its items were paid.
// Pure, so it is tested on synthetic numbers.

/**
 * discount: taken off (a promotion, a card); markup: added (service in a café); rounding: the receipt
 * total rounded to tenge while items have tiyn — not shown as a line.
 */
export type AdjustmentKind = 'discount' | 'markup' | 'rounding';
/** sum: tiyn, signed (a discount is negative); name: as the receipt prints it, null when it has none */
export type Adjustment = { kind: AdjustmentKind; name: string | null; sum: number };

/** What was paid for an item: its shelf sum and its share of discounts and markups. */
export const paidOf = (item: { sum: number; adjust?: number | null }) => item.sum + (item.adjust ?? 0);

/** The item's adjust column: the sum of its shares. */
export const adjustOf = (list: readonly Adjustment[] | null | undefined) => (list ?? []).reduce((a, x) => a + x.sum, 0);

/**
 * Splits an amount (tiyn, signed) over items in proportion to their sums, in whole tiyn that add up
 * exactly: the remainder goes to the largest shares first. Items that are all zero share it equally.
 */
export function spread(weights: readonly number[], amount: number): number[] {
  const n = weights.length;
  if (n === 0 || amount === 0) return weights.map(() => 0);
  const w = weights.map((x) => Math.max(0, x));
  const total = w.reduce((a, x) => a + x, 0);
  const base = total > 0 ? w : w.map(() => 1);
  const sum = total > 0 ? total : n;
  const sign = Math.sign(amount);
  const abs = Math.abs(amount);
  const exact = base.map((x) => (abs * x) / sum);
  const out = exact.map(Math.floor);
  let left = abs - out.reduce((a, x) => a + x, 0);
  const order = exact.map((x, i) => ({ i, frac: x - Math.floor(x), w: base[i] })).sort((a, b) => b.frac - a.frac || b.w - a.w || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) out[order[k].i] += 1;
  return out.map((x) => x * sign);
}

/** Adds a share to an item's list, merging it with one of the same kind and name. */
export function addShare(list: readonly Adjustment[] | null | undefined, share: Adjustment): Adjustment[] {
  const out = [...(list ?? [])];
  if (share.sum === 0) return out;
  const i = out.findIndex((x) => x.kind === share.kind && x.name === share.name);
  if (i < 0) out.push(share);
  else out[i] = { ...out[i], sum: out[i].sum + share.sum };
  return out.filter((x) => x.sum !== 0);
}

/** Under this difference per item with tiyn, a receipt total that differs from its items is rounding. */
export const ROUNDING_PER_ITEM = 100;

/** The most a receipt's rounding can be: 1 ₸ per item with tiyn, at least 1 ₸. */
export const roundingLimit = (sums: readonly number[]) => Math.max(ROUNDING_PER_ITEM, sums.filter((s) => s % 100 !== 0).length * ROUNDING_PER_ITEM);

type Line = { sum: number; adjustments?: Adjustment[] | null };

/**
 * A parsed receipt made whole: the receipt-wide discounts and markups are split over its items by
 * their sums, and whatever still differs from the total is split too — as rounding when it is small,
 * else as a discount or markup with no name (the receipt did not say). mismatch: such an unnamed
 * difference was left; the receipt shows it as a line.
 */
export function settleReceipt<T extends Line>(items: readonly T[], receiptWide: readonly Adjustment[], total: number): { items: (T & { adjustments: Adjustment[] })[]; mismatch: boolean } {
  let lists = items.map((it) => (it.adjustments ?? []).filter((x) => x.sum !== 0));
  const sums = items.map((it) => it.sum);
  for (const a of receiptWide) {
    const parts = spread(sums, a.sum);
    lists = lists.map((l, i) => addShare(l, { ...a, sum: parts[i] }));
  }
  const paid = lists.reduce((acc, l, i) => acc + sums[i] + adjustOf(l), 0);
  const rest = total - paid;
  let mismatch = false;
  if (rest !== 0 && items.length > 0) {
    const rounding = Math.abs(rest) < roundingLimit(sums);
    mismatch = !rounding;
    const share: Omit<Adjustment, 'sum'> = rounding ? { kind: 'rounding', name: null } : { kind: rest < 0 ? 'discount' : 'markup', name: null };
    const parts = spread(sums, rest);
    lists = lists.map((l, i) => addShare(l, { ...share, sum: parts[i] }));
  }
  return { items: items.map((it, i) => ({ ...it, adjustments: lists[i] })), mismatch };
}

/**
 * After items of a receipt changed (one removed, a price corrected): the new total is what they are
 * paid; a total that was whole tenge stays whole — the difference goes as rounding to the largest item.
 * Returns the total and, if needed, that item's index and its new list.
 */
export function settleTotal(items: readonly { sum: number; adjust?: number | null; adjustments?: Adjustment[] | null }[], wasWhole: boolean): { total: number; fix: { index: number; adjustments: Adjustment[] } | null } {
  const paid = items.reduce((a, it) => a + paidOf(it), 0);
  if (!wasWhole || paid % 100 === 0 || items.length === 0) return { total: Math.max(0, paid), fix: null };
  const rounded = Math.round(paid / 100) * 100;
  let index = 0;
  items.forEach((it, i) => {
    if (it.sum > items[index].sum) index = i;
  });
  return {
    total: Math.max(0, rounded),
    fix: { index, adjustments: addShare(items[index].adjustments, { kind: 'rounding', name: null, sum: rounded - paid }) },
  };
}

/** The lines under a receipt's items: its discounts and markups summed over items, without rounding, in order of appearance. */
export function adjustmentLines(items: readonly { adjustments?: Adjustment[] | null }[]): Adjustment[] {
  let out: Adjustment[] = [];
  for (const it of items) for (const a of it.adjustments ?? []) if (a.kind !== 'rounding') out = addShare(out, a);
  return out;
}
