// Asks the national catalog about products bought and not asked yet, in the background: after a receipt
// loads, when the app opens or comes to the front, and every couple of minutes while it is open. A scan
// never waits for it. Answers go to the products table, then the items of those products are guessed
// again (DECISIONS «Автокатегории: Нацкаталог и типы товара»).

import { and, eq, isNotNull } from 'drizzle-orm';

import { catalogType } from '@/lib/catalogType';
import { toLocalIso } from '@/lib/dates';
import { fetchCatalogCard, isDue, NktUnavailable } from '@/lib/nkt';

import { db } from './client';
import { nameItemsFromCards, reguessProducts } from './repo';
import { items, products, transactions } from './schema';

/** products asked per run: a first run over old receipts is spread over a few runs */
const PER_RUN = 20;
let running = false;

/** Asks the catalog about up to PER_RUN products; quiet on any failure. Returns how many were answered. */
export async function lookupProducts(): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    const now = new Date();
    const known = new Map(db.select().from(products).all().map((p) => [p.ntin, p]));
    const ntins = [
      ...new Set(
        db
          .select({ ntin: items.ntin })
          .from(items)
          .innerJoin(transactions, eq(items.transactionId, transactions.id))
          .where(and(eq(transactions.source, 'qr'), isNotNull(items.ntin)))
          .all()
          .map((r) => r.ntin!),
      ),
    ].filter((ntin) => isDue(known.get(ntin), now));

    const answered: string[] = [];
    for (const ntin of ntins.slice(0, PER_RUN)) {
      const checkedAt = toLocalIso(new Date());
      try {
        const card = await fetchCatalogCard(ntin);
        const row = card
          ? { ntin, name: card.name, tnved: card.tnved, categories: card.categories, type: catalogType(card), status: 'found' as const, attempts: 0, checkedAt }
          : { ntin, name: null, tnved: null, categories: null, type: null, status: 'missing' as const, attempts: 0, checkedAt };
        db.insert(products).values(row).onConflictDoUpdate({ target: products.ntin, set: row }).run();
        answered.push(ntin);
      } catch (e) {
        if (!(e instanceof NktUnavailable)) throw e;
        const attempts = (known.get(ntin)?.attempts ?? 0) + 1;
        const row = { ntin, name: null, tnved: null, categories: null, type: null, status: 'error' as const, attempts, checkedAt };
        db.insert(products).values(row).onConflictDoUpdate({ target: products.ntin, set: { status: 'error', attempts, checkedAt } }).run();
        // the site is down or changed: the rest waits for the next run instead of failing one by one
        break;
      }
    }
    reguessProducts(answered);
    // a Magnum line in Kazakh gets its card's Russian name — a card known from before too (a repeat purchase)
    nameItemsFromCards();
    return answered.length;
  } catch {
    return 0;
  } finally {
    running = false;
  }
}
