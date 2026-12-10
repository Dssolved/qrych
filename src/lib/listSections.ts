// Groups the month's transactions into day sections for the main list, with day and month totals.
import { showsAsReceipt, type Transaction } from '@/db/schema';
import type { CategoryIndex } from '@/hooks/useCategories';
import { countsInTotals } from '@/lib/counted';
import { unionTags } from '@/lib/notes';

export type ItemSum = { transactionId: number; categoryId: number | null; sum: number; tags?: string[] | null };

export type Row = Transaction & { icon: string; colorKey: string | null; title: string; subtitle: string; tags: string[] };

export type DaySection = {
  /** "YYYY-MM-DD" */
  day: string;
  /** tiyn spent that day (positive) */
  expense: number;
  /** tiyn received that day */
  income: number;
  data: Row[];
};

type Cats = Pick<CategoryIndex, 'fullName' | 'icon' | 'colorKey'>;


export function buildSections(txs: Transaction[], sums: ItemSum[], cats: Cats, receiptLabel: string) {
  const perTx = new Map<number, Map<number | null, number>>();
  const tagsOf = new Map<number, (string[] | null | undefined)[]>();
  for (const it of sums) {
    tagsOf.set(it.transactionId, [...(tagsOf.get(it.transactionId) ?? []), it.tags]);
    const m = perTx.get(it.transactionId) ?? new Map<number | null, number>();
    m.set(it.categoryId, (m.get(it.categoryId) ?? 0) + it.sum);
    perTx.set(it.transactionId, m);
  }

  let expense = 0;
  let income = 0;
  const byDay = new Map<string, DaySection>();

  for (const tx of txs) {
    const day = tx.occurredAt.slice(0, 10);
    const section = byDay.get(day) ?? { day, expense: 0, income: 0, data: [] };
    byDay.set(day, section);

    const ranked = [...(perTx.get(tx.id) ?? new Map<number | null, number>()).entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked[0]?.[0];
    const names = ranked.map(([id]) => cats.fullName(id));
    const categoriesLine = names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '');

    // a group: its name. Several categories (a receipt, a split purchase): where it was is what tells it apart.
    // one category: the category, and where it was goes under it
    let title: string;
    let details: (string | null)[];
    if (tx.source === 'group') {
      title = tx.title ?? receiptLabel;
      details = [tx.places?.join(', ') ?? null, categoriesLine];
    } else if (showsAsReceipt(tx)) {
      // the store is known only once OFD gives the receipt; the row shows the waiting state until then
      title = tx.storeName ?? receiptLabel;
      details = [tx.status === 'ok' ? categoriesLine : null];
    } else if (names.length > 1) {
      title = tx.storeName ?? categoriesLine;
      details = [tx.storeName ? categoriesLine : null];
    } else if (tx.refundOf != null) {
      // money given back for a purchase: who gave it and for which shop
      title = top !== undefined ? cats.fullName(top) : (tx.storeName ?? '');
      details = [tx.counterparty, tx.storeName];
    } else {
      title = top !== undefined ? cats.fullName(top) : (tx.storeName ?? tx.note ?? '');
      details = [tx.kind === 'income' ? tx.counterparty : top !== undefined ? tx.storeName : null];
    }
    const subtitle = [tx.note, ...details].filter(Boolean).join(' · ');

    // a transfer only moves money between one's own accounts: it is in the list, not in what came or went (wave 11)
    if (tx.kind !== 'transfer' && countsInTotals(tx)) {
      if (tx.kind === 'income') {
        income += tx.total;
        section.income += tx.total;
      } else {
        expense += tx.total;
        section.expense += tx.total;
      }
    }
    section.data.push({ ...tx, icon: cats.icon(top), colorKey: cats.colorKey(top), title, subtitle, tags: unionTags(tagsOf.get(tx.id) ?? []) });
  }

  return { sections: [...byDay.values()], expense, income };
}

/** A list item of the main screen: a day's header (sticky) or its card of rows. */
export type ListItem = { kind: 'header' | 'card'; key: string; day: DaySection };

/**
 * Flattens days into header + card items for a FlatList with sticky headers: the header is its
 * own item (so stickyHeaderIndices can pin it), the card stays one item (drawn whole, no seams).
 */
export function listItems(sections: DaySection[]): { items: ListItem[]; sticky: number[] } {
  const items: ListItem[] = [];
  const sticky: number[] = [];
  for (const day of sections) {
    sticky.push(items.length);
    items.push({ kind: 'header', key: `h${day.day}`, day });
    items.push({ kind: 'card', key: `c${day.day}`, day });
  }
  return { items, sticky };
}
