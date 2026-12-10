// Demo data for QRych Dev: one real receipt (the Small fixture) and a spread of manual entries,
// so screens and palettes can be judged on something that looks like a real month.
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import small from '@/lib/__fixtures__/oofd-small.json';
import { toLocalIso } from '@/lib/dates';
import { parseQrUrl, parseReceipt } from '@/lib/ofd';

import { db } from './client';
import { checkPending, checkReceipt, devOfd } from './receiptChecks';
import { addReceiptFromQr, saveManual, saveParsedReceipt, saveReceiptFromQr } from './repo';
import { bankNotifications, categories, items, type Kind, transactions } from './schema';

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
      saveManual({ kind, amount, categoryId, note: note ?? null, store: null, counterparty: null, tags: [], occurredAt: toLocalIso(d) });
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

/**
 * A made-up receipt with a discount of the whole receipt (a bakery) or a service markup on each item (a café),
 * in the shape oofd gives (SOURCES, 2026-11-13), saved as if OFD had answered: for the lines under the items.
 */
export function addDemoAdjustedReceipt(kind: 'discount' | 'markup') {
  const now = new Date();
  const item = (name: string, sum: number, markup = 0) => ({
    commodity: { name, quantity: 1, price: sum, sum, measureUnitCode: '796', ntin: '' },
    itemType: 1,
    discount: null,
    markup: markup ? { name: null, sum: markup } : null,
  });
  const lines =
    kind === 'discount'
      ? [item('Пирог мясной', 2000), item('Корзинка ягодная', 650), item('Ватрушка с творогом', 430), { commodity: null, itemType: 5, discount: { discount: true, name: 'Акция дня', sum: 65 }, markup: null }]
      : [item('Чай зелёный 0,4 л', 790, 79), item('Флэт уайт 0,2 л', 1290, 129), item('Кофе обычный', 0)];
  const totalSum = kind === 'discount' ? 3015 : 2288;
  const json = {
    orgTitle: kind === 'discount' ? 'ТОО "Демо пекарня"' : 'ИП Демо кофейня',
    ticket: { fiscalId: `demo-${kind}-${now.getTime()}`, transactionDate: toLocalIso(now), operationType: 2, totalSum, items: lines },
  };
  const tx = db
    .insert(transactions)
    .values({ kind: 'expense', source: 'qr', status: 'pending', occurredAt: toLocalIso(now), total: totalSum * 100, kkmId: 'demo', fiscalId: json.ticket.fiscalId })
    .returning()
    .get();
  saveParsedReceipt(tx, parseReceipt(json, { kkmId: 'demo', fiscalId: json.ticket.fiscalId }), json);
}

/**
 * One product bought three times in two stores at different prices (wave 6, step 4): its page shows the price
 * going up and the stores side by side. Receipts 20, 10 and 2 days ago; the same NTIN, so it is one product.
 */
export function addDemoPriceHistory() {
  const buys: [number, string, number][] = [
    [20, 'ТОО "Демо пекарня"', 480],
    [10, 'ИП Демо кофейня', 560],
    [2, 'ТОО "Демо пекарня"', 520],
  ];
  for (const [daysAgo, orgTitle, price] of buys) {
    const at = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const json = {
      orgTitle,
      ticket: {
        fiscalId: `demo-price-${daysAgo}-${at.getTime()}`,
        transactionDate: toLocalIso(at),
        operationType: 2,
        totalSum: price,
        items: [{ commodity: { name: 'Молоко Демо 2,5% 1 л', quantity: 1, price, sum: price, measureUnitCode: '796', ntin: '0200000000099' }, itemType: 1, discount: null, markup: null }],
      },
    };
    const tx = db
      .insert(transactions)
      .values({ kind: 'expense', source: 'qr', status: 'pending', occurredAt: toLocalIso(at), total: price * 100, kkmId: 'demo', fiscalId: json.ticket.fiscalId })
      .returning()
      .get();
    saveParsedReceipt(tx, parseReceipt(json, { kkmId: 'demo', fiscalId: json.ticket.fiscalId }), json);
  }
}

/** A receipt OFD does not know (made-up fiscal number), so it stays pending: for testing the waiting states. */
export async function addDemoPendingReceipt() {
  // an hour ago: «Ввести вручную» is offered at once (MANUAL_AFTER_MIN)
  const now = new Date(Date.now() - 61 * 60_000);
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

/**
 * The newest receipt laid out by hand «comes» from OFD (wave 15): its link becomes the Small receipt's and it is asked
 * at once — the banner, the mark in the list and the question on its screen.
 */
export async function demoArrival() {
  const tx = db
    .select()
    .from(transactions)
    .where(and(eq(transactions.source, 'manual'), isNotNull(transactions.qrUrl), isNull(transactions.arrival)))
    .orderBy(desc(transactions.id))
    .get();
  if (!tx) throw new Error('No receipt laid out by hand: «Add a pending receipt», open it, «Ввести вручную», save');
  db.update(transactions).set({ qrUrl: SMALL_QR }).where(eq(transactions.id, tx.id)).run();
  await checkReceipt(tx.id);
}

/** How OFD behaves in a pretend scan: answers at once, answers in 4 s, never has the receipt. */
export type DemoScan = 'fast' | 'slow' | 'never' | 'unknown';

const SMALL_QR = 'http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842';

/**
 * A receipt «read» by the camera in a pretend scan (QRych Dev): saved as pending like a real scan, with a fiscal
 * number of its own so it is never a duplicate. «fast» and «slow» load the Small receipt from OFD, «never» has a
 * made-up fiscal number OFD does not know.
 */
export function saveDemoScan(kind: DemoScan) {
  const now = new Date();
  const t = toLocalIso(now).replace(/[-:]/g, '').slice(0, 15);
  // «unknown»: a receipt link of an OFD the app cannot ask, saved the way a real one is
  if (kind === 'unknown') {
    const link = `https://check.example-ofd.kz/t?i=7${now.getTime() % 1e7}&f=600700000001&s=2900.00&t=${t}`;
    return { q: parseQrUrl(link), saved: saveReceiptFromQr(link) };
  }
  const url = kind === 'never' ? `https://consumer.oofd.kz/?i=9${now.getTime() % 1e7}&f=010100805135&s=3150.00&t=${t}` : SMALL_QR;
  const q = { ...parseQrUrl(url), occurredAt: toLocalIso(now) };
  const { id } = db
    .insert(transactions)
    .values({ kind: 'expense', source: 'qr', status: 'pending', occurredAt: q.occurredAt, total: q.total, qrUrl: url, kkmId: 'demo', fiscalId: `demo-scan-${now.getTime()}` })
    .returning({ id: transactions.id })
    .get();
  devOfd.delayMs = kind === 'slow' ? 4000 : 0;
  return { q, saved: { status: 'new' as const, id, needsPage: false, unsupported: false } };
}

// ---------- three years, for measuring on volume ----------

const STORES = ['Magnum', 'Small', 'Galmart', 'Anvar', 'Toimart', 'Arzan', 'Fix Price', 'Sulpak', 'Technodom', 'Kaspi Магазин'];
const PRODUCTS = [
  'Молоко 2,5% 1 л', 'Хлеб Бородинский', 'Яйца С1 10 шт', 'Куриное филе', 'Гречка 900 г', 'Помидоры', 'Огурцы',
  'Бананы', 'Яблоки Гала', 'Сыр Российский', 'Кефир 1%', 'Масло сливочное', 'Макароны', 'Рис басмати', 'Чай зелёный',
  'Шоколад', 'Вода 1,5 л', 'Пакет', 'Средство для посуды', 'Зубная паста', 'Сок яблочный', 'Творог 5%', 'Колбаса',
];
const MANUAL_KEYS: [key: string, minTenge: number, maxTenge: number][] = [
  ['cafe.fastfood', 1200, 4500], ['cafe.restaurants', 4000, 18000], ['cafe.canteen', 800, 2500], ['transport.taxi', 900, 4000],
  ['transport.public', 200, 400], ['health.medicine', 1500, 9000], ['fun.games', 2000, 15000], ['things.clothes', 6000, 40000],
  ['household.chemicals', 900, 5000], ['gifts', 5000, 30000],
];

/** Small deterministic random generator, so a reseed gives the same data. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/**
 * About 150 transactions a month for 36 months: receipts (5–15 items over grocery categories),
 * manual expenses, rent, salary and scholarship. Bulk-inserted in one SQLite transaction, for
 * measuring the list and stats on the volume a Money Manager import would bring.
 */
export function seedThreeYears() {
  const byKey = new Map(
    db
      .select({ id: categories.id, key: categories.key })
      .from(categories)
      .all()
      .map((c) => [c.key, c.id]),
  );
  const food = [...byKey.entries()].filter(([k]) => k?.startsWith('food.')).map(([, id]) => id);
  const rand = rng(42);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const now = new Date();
  const runId = Date.now();

  db.transaction((t) => {
    for (let monthsAgo = 0; monthsAgo < 36; monthsAgo++) {
      const year = now.getFullYear();
      const month = now.getMonth() - monthsAgo;
      const days = new Date(year, month + 1, 0).getDate();
      const lastDay = monthsAgo === 0 ? now.getDate() : days;
      const at = (day: number) =>
        toLocalIso(new Date(year, month, day, 8 + Math.floor(rand() * 14), Math.floor(rand() * 60)));

      // monthly ones
      const fixed: [Kind, string, number, number][] = [
        ['expense', 'housing.rent', 150000, 1],
        ['expense', 'housing.utilities', 12000 + Math.floor(rand() * 6000), 5],
        ['expense', 'subs.youtube', 1990, 3],
        ['income', 'income.salary', 350000, 5],
        ['income', 'income.scholarship', 42000, 10],
        ['income', 'income.deposit', 5000 + Math.floor(rand() * 5000), 28],
      ];
      for (const [kind, key, tenge, day] of fixed) {
        if (day > lastDay) continue;
        const total = tenge * 100;
        const tx = t
          .insert(transactions)
          .values({ kind, source: 'manual', occurredAt: at(day), total })
          .returning({ id: transactions.id })
          .get();
        t.insert(items).values({ transactionId: tx.id, name: '', price: total, sum: total, categoryId: byKey.get(key) ?? null, categorySource: 'user' }).run();
      }

      // ~144 everyday ones: about half receipts with 5–15 items, half manual
      const count = Math.round((144 * lastDay) / days);
      for (let i = 0; i < count; i++) {
        const day = 1 + Math.floor(rand() * lastDay);
        if (rand() < 0.5) {
          const n = 5 + Math.floor(rand() * 11);
          const rows = Array.from({ length: n }, (_, position) => {
            const price = (200 + Math.floor(rand() * 2800)) * 100;
            const quantity = rand() < 0.8 ? 1 : 2;
            return { position, name: pick(PRODUCTS), price, quantity, sum: price * quantity, categoryId: pick(food) ?? null, categorySource: 'dict' as const };
          });
          const total = rows.reduce((a, r) => a + r.sum, 0);
          const tx = t
            .insert(transactions)
            .values({
              kind: 'expense',
              source: 'qr',
              occurredAt: at(day),
              total,
              storeName: pick(STORES),
              kkmId: 'demo3y',
              fiscalId: `${runId}-${monthsAgo}-${i}`,
            })
            .returning({ id: transactions.id })
            .get();
          t.insert(items).values(rows.map((r) => ({ ...r, transactionId: tx.id }))).run();
        } else {
          const [key, min, max] = pick(MANUAL_KEYS);
          const total = (min + Math.floor(rand() * (max - min))) * 100;
          const tx = t
            .insert(transactions)
            .values({ kind: 'expense', source: 'manual', occurredAt: at(day), total })
            .returning({ id: transactions.id })
            .get();
          t.insert(items).values({ transactionId: tx.id, name: '', price: total, sum: total, categoryId: byKey.get(key) ?? null, categorySource: 'user' }).run();
        }
      }
    }
  });
}

/**
 * Kaspi pushes of every kind the Inbox knows, made up in the shapes of real ones (SOURCES «Уведомления
 * Kaspi»), posted over the last hours: to try the Inbox in QRych Dev without waiting for real ones.
 */
export function addDemoKaspiPushes() {
  const now = Date.now();
  const at = (minutesAgo: number) => toLocalIso(new Date(now - minutesAgo * 60_000));
  const pushes: { title: string; text: string; ago: number }[] = [
    { title: 'Kaspi Gold', text: 'Покупка: 1 250 ₸\nTAXI.CO\nДоступно: 8 750 ₸', ago: 90 },
    { title: 'Kaspi Gold', text: 'Пополнение: 1 250 ₸\nИван И.', ago: 60 },
    { title: 'Kaspi Gold', text: 'Покупка: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 6 450 ₸', ago: 50 },
    { title: 'Kaspi Gold', text: 'Отмена покупки: 5 $ (2 300 ₸)\nSome Software Inc\nДоступно: 8 750 ₸', ago: 45 },
    { title: 'Kaspi Gold', text: 'Пополнение: 100 000 ₸\nС другого банка\nДоступно: 108 750 ₸', ago: 30 },
    { title: 'Платежи', text: 'Билет Onay. Оплата проезда', ago: 20 },
    // interest is written by itself (into «Депозит»), the other deposit push waits without «Расход»
    { title: 'Kaspi Депозит D-007', text: 'Проценты за октябрь: \n 4 321,09 ₸\nНа Депозите: 654 321,98 ₸', ago: 15 },
    { title: 'Kaspi Депозит D-007', text: 'Пополнение Депозита: 50 000 ₸\nНа Депозите: 704 321,98 ₸', ago: 10 },
    { title: 'Огромные скидки', text: 'До -50% от крутых брендов', ago: 5 },
  ];
  db.transaction((t) => {
    for (const p of pushes) {
      t.insert(bankNotifications)
        .values({ uid: `demo|${now}|${p.ago}`, package: 'kz.kaspi.mobile', postedAt: at(p.ago), title: p.title, text: p.text, bigText: p.text })
        .run();
    }
  });
}
