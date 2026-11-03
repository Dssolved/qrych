// Demo data for QRych Dev: one real receipt (the Small fixture) and a spread of manual entries,
// so screens and palettes can be judged on something that looks like a real month.
import { eq } from 'drizzle-orm';

import small from '@/lib/__fixtures__/oofd-small.json';
import { toLocalIso } from '@/lib/dates';
import { parseReceipt } from '@/lib/ofd';

import { db } from './client';
import { checkPending } from './receiptChecks';
import { addReceiptFromQr, saveManual, saveParsedReceipt } from './repo';
import { categories, type Kind, transactions } from './schema';

const MANUAL: [kind: Kind, key: string, tenge: number, daysAgo: number, note?: string][] = [
  ['expense', 'cafe.fastfood', 2490, 0, 'Шаурма'],
  ['expense', 'transport.taxi', 1850, 1, 'Яндекс Go'],
  ['expense', 'subs.youtube', 1990, 2],
  ['expense', 'housing.rent', 150000, 2],
  ['expense', 'housing.utilities', 14800, 3, 'Свет и вода'],
  ['expense', 'health.medicine', 4200, 4, 'Аптека'],
  ['expense', 'things.shoes', 24900, 6, 'Кроссовки'],
  ['expense', 'food.fruit', 3100, 7],
  ['expense', 'fun.games', 6500, 9],
  ['expense', 'health.care', 5000, 11],
  ['expense', 'transport.public', 1200, 12],
  ['expense', 'fun.books', 7900, 15, 'Атомные привычки'],
  ['expense', 'gifts', 12000, 18, 'Подарок маме'],
  ['income', 'income.salary', 350000, 5],
  ['income', 'income.scholarship', 42000, 10],
  ['income', 'income.deposit', 8700, 20],
];

export function seedDemoData() {
  const byKey = new Map(
    db
      .select({ id: categories.id, key: categories.key })
      .from(categories)
      .all()
      .map((c) => [c.key, c.id]),
  );
  const now = new Date();

  // half a year of history so trends have something to show; older months vary a bit
  for (let monthsAgo = 0; monthsAgo < 6; monthsAgo++) {
    const scale = monthsAgo === 0 ? 1 : 0.7 + ((monthsAgo * 37) % 60) / 100;
    for (const [kind, key, tenge, daysAgo, note] of MANUAL) {
      const categoryId = byKey.get(key);
      if (!categoryId) continue;
      // skip some entries in older months so they don't all look the same
      if (monthsAgo > 0 && (daysAgo + monthsAgo) % 3 === 0) continue;
      const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, now.getDate() - daysAgo, 12 + (daysAgo % 8), 15);
      const amount = kind === 'income' ? tenge * 100 : Math.round(tenge * scale) * 100;
      saveManual({ kind, amount, categoryId, parts: [], note: note ?? null, store: null, occurredAt: toLocalIso(d) });
    }
  }

  // the Small receipt a few times: this month twice, and once in each of the last three months
  const receiptDays: [monthsAgo: number, daysAgo: number][] = [[0, 0], [0, 6], [1, 3], [2, 10], [3, 5]];
  let last;
  for (const [monthsAgo, daysAgo] of receiptDays) {
    const json = JSON.parse(JSON.stringify(small));
    const fiscalId = `demo-${Date.now()}-${monthsAgo}-${daysAgo}`;
    const parsed = parseReceipt(json, { kkmId: 'demo', fiscalId });
    parsed.occurredAt = toLocalIso(new Date(now.getFullYear(), now.getMonth() - monthsAgo, now.getDate() - daysAgo, 9, 30));
    const tx = db
      .insert(transactions)
      .values({
        kind: 'expense',
        source: 'qr',
        status: 'pending',
        occurredAt: parsed.occurredAt,
        total: parsed.total,
        kkmId: 'demo',
        fiscalId,
      })
      .returning()
      .get();
    saveParsedReceipt(tx, parsed, json);
    last = tx;
  }
  return last && db.select().from(transactions).where(eq(transactions.id, last.id)).get();
}

/** A receipt OFD does not know (made-up fiscal number), so it stays pending: for testing the waiting states. */
export async function addDemoPendingReceipt() {
  const now = new Date();
  const t = toLocalIso(now).replace(/[-:]/g, '').slice(0, 15);
  await addReceiptFromQr(`https://consumer.oofd.kz/?i=9${now.getTime() % 1e7}&f=010100805135&s=3150.00&t=${t}`);
}

/** A pending receipt OFD does have (the Small one), checked right away: for testing the «чек разобран» banner. */
export async function addDemoLoadingReceipt() {
  db.insert(transactions)
    .values({
      kind: 'expense',
      source: 'qr',
      status: 'pending',
      occurredAt: toLocalIso(new Date()),
      total: 562400,
      qrUrl: 'http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842',
      kkmId: 'demo',
      fiscalId: `demo-loading-${Date.now()}`,
    })
    .run();
  await checkPending();
}
