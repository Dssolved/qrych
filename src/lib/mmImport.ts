// Money Manager history → QRych transactions (docs/DECISIONS.md "Импорт из Money Manager").
// Pure: rows read from the .mmbak database in, transactions and a summary out. The mapping table
// was agreed with Artyom; anything it doesn't know goes to the section / "Other" and is listed.
import { guessCategoryKey, guessType } from './autocat';
import { type ProductType, typeWithin } from './productTypes';

/** a row of ZCATEGORY */
export type MmCategory = { uid: string; name: string; type: number | string; pUid: string | null; isDel?: number | string | null };
/** a row of INOUTCOME */
export type MmOperation = {
  uid: string;
  wdate: string;
  zdate: number | string | null;
  doType: number | string;
  amount: number | string | null;
  zmoney?: string | null;
  note: string | null;
  ctgUid: string | null;
  currencyUid: string | null;
  isDel: number | string | null;
};

export type MmTransaction = {
  externalId: string;
  kind: 'expense' | 'income';
  /** local "YYYY-MM-DDTHH:mm:ss": the day from WDATE, the time of day from ZDATE */
  occurredAt: string;
  /** tiyn */
  total: number;
  note: string | null;
  categoryKey: string;
  /** what the note names, when it fits the category (productTypes.typeWithin) */
  type: ProductType | null;
};

export type MmSummary = {
  from: string | null;
  to: string | null;
  expense: { count: number; sum: number };
  income: { count: number; sum: number };
  skipped: { adjustments: number; afterCutoff: number; deleted: number; service: number; otherCurrency: number };
  otherCurrencies: string[];
  already: number;
  /** by QRych section key (income keys are sections themselves), biggest first */
  bySection: { key: string; count: number; sum: number }[];
  /** MM categories the table does not know: where they went */
  unmapped: { name: string; count: number; key: string }[];
};

/** Everything from 1 November 2026 on is kept in QRych already. */
export const MM_CUTOFF = '2026-11-01';
const KZT = 'KZT_KZT';
const ADJUSTMENT = '-4';

const LETTERS = '0-9A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі';
const NON_LETTERS = new RegExp(`[^${LETTERS}]+`, 'g');
/** "🍞 Bread" → "bread", "Canteen/cafe/fast food" → "canteen cafe fast food" */
export const normName = (name: string) => name.replace(NON_LETTERS, ' ').trim().toLowerCase().replace(/ё/g, 'е');

const has = (note: string, re: RegExp) => re.test(note.toLowerCase().replace(/ё/g, 'е'));
const TICKETS = /билет|поезд|самолет|авиа|багаж|канатк|ticket|train|flight/;
const FAMILY = /(^|\s|подарок )от (мам|пап|бабушк|дедушк|брат|сестр|родител|семь|тет|дяд)/;
/** a guess by note, only within the given key prefixes */
const guessWithin = (note: string, prefixes: string[]) => {
  const key = guessCategoryKey(note);
  return key && prefixes.some((p) => key === p || key.startsWith(`${p}.`)) ? key : null;
};

type Rule = string | ((note: string) => string);
type Section = { self: Rule; subs?: Record<string, Rule>; kind: 'expense' | 'income' };

const housing: Rule = (n) =>
  has(n, /аренд|общежит/) ? 'housing.rent' : has(n, /казактелеком|интернет|internet/) ? 'housing.internet' : 'housing.utilities';
const small: Rule = (n) => guessCategoryKey(n) ?? 'things';
// shampoo and razors were kept under household goods in MM; in QRych they are personal care
const household: Rule = (n) => guessWithin(n, ['household', 'health.care']) ?? 'household';
const TRANSPORT = /бенз|транспортн\S* карт|онай/;

/** MM section (normalized name) → QRych key; subcategories by their own normalized name */
const TABLE: Record<string, Section> = {
  food: {
    kind: 'expense',
    self: 'food',
    subs: {
      bread: 'food.bread',
      'dairy products': 'food.dairy',
      eggs: 'food.eggs',
      meat: 'food.meat',
      groats: 'food.groats',
      drinks: 'food.drinks',
      tea: 'food.tea',
      'no sugar snacks': 'food.nosugar',
      sweets: 'food.sweets',
      fruit: 'food.fruit',
      vegetables: 'food.vegetables',
      'dried fruit and nuts': 'food.nuts',
      semis: 'food.semis',
      other: 'food',
    },
  },
  'canteen cafe fast food': {
    kind: 'expense',
    self: 'cafe',
    subs: { 'fast food': 'cafe.fastfood', 'narxoz canteen': 'cafe.canteen', 'ready meals': 'cafe.ready', other: 'cafe' },
  },
  transport: {
    kind: 'expense',
    self: 'transport',
    subs: {
      'bus metro': 'transport.public',
      taxi: 'transport.taxi',
      other: (n) => (has(n, TICKETS) ? 'transport.tickets' : 'transport'),
    },
  },
  subscriptions: {
    kind: 'expense',
    self: 'subs',
    subs: { cloude: 'subs.claude', claude: 'subs.claude', 'yandex plus': 'subs.yandex', 'youtube premium': 'subs.youtube' },
  },
  health: {
    kind: 'expense',
    self: 'health',
    subs: { health: 'health.doctors', hospital: 'health.doctors', medicine: 'health.medicine', 'care products': 'health.care' },
  },
  gifts: { kind: 'expense', self: 'gifts' },
  entertainments: { kind: 'expense', self: 'fun', subs: { steam: 'fun.games' } },
  books: { kind: 'expense', self: 'fun.books' },
  sport: { kind: 'expense', self: 'things.gear' },
  haircut: { kind: 'expense', self: 'health' },
  'municipal services': { kind: 'expense', self: housing },
  'small purchases': { kind: 'expense', self: small },
  'big purchases': { kind: 'expense', self: (n) => (has(n, /велосипед|bike/) ? 'things.gear' : 'things') },
  'clothes shoes': { kind: 'expense', self: (n) => (has(n, /обув|кроссовк|ботин|кеды|туфл|сапог|shoes/) ? 'things.shoes' : 'things.clothes') },
  'household goods': { kind: 'expense', self: household },
  'для дома': { kind: 'expense', self: household },
  other: {
    kind: 'expense',
    self: (n) =>
      has(n, /стрижк/)
        ? 'health'
        : has(n, /\bnothing\b/)
          ? 'things.electronics'
          : has(n, TICKETS)
            ? 'transport.tickets'
            : has(n, TRANSPORT)
              ? 'transport'
              : has(n, /чемодан/)
                ? 'things'
                : 'other',
  },
  // income: sections only
  зарплата: { kind: 'income', self: 'income.salary' },
  salary: { kind: 'income', self: 'income.salary' },
  работа: { kind: 'income', self: 'income.salary' },
  стипендия: { kind: 'income', self: 'income.scholarship' },
  scholarship: { kind: 'income', self: 'income.scholarship' },
  депозит: { kind: 'income', self: 'income.deposit' },
  deposit: { kind: 'income', self: 'income.deposit' },
  другое: {
    kind: 'income',
    self: (n) => (has(n, FAMILY) ? 'income.family' : has(n, /депозит|deposit/) ? 'income.deposit' : 'income.other'),
  },
};
// income "Other" in English, if MM was in English when it was made
const INCOME_OTHER = TABLE['другое'];

const apply = (rule: Rule, note: string) => (typeof rule === 'string' ? rule : rule(note));
const isRoot = (pUid: string | null) => !pUid || pUid === '0';

/** QRych key for an operation's MM category; `unmapped` when the table did not know it. */
export function mapCategory(
  cats: Map<string, MmCategory>,
  ctgUid: string | null,
  kind: 'expense' | 'income',
  note: string,
): { key: string; unmapped?: string } {
  const fallback = kind === 'income' ? 'income.other' : 'other';
  const cat = ctgUid ? cats.get(ctgUid) : undefined;
  if (!cat) return { key: fallback, unmapped: '—' };
  const parent = isRoot(cat.pUid) ? null : cats.get(cat.pUid!);
  const rootName = normName((parent ?? cat).name);
  const section = kind === 'income' && rootName === 'other' ? INCOME_OTHER : TABLE[rootName];
  const label = parent ? `${parent.name} → ${cat.name}` : cat.name;
  if (!section || section.kind !== kind) return { key: fallback, unmapped: label };
  if (!parent) return { key: apply(section.self, note) };
  const sub = section.subs?.[normName(cat.name)];
  // a section with a rule by note applies it to its subcategories too
  if (sub) return { key: apply(sub, note) };
  if (!section.subs) return { key: apply(section.self, note) };
  return { key: apply(section.self, note), unmapped: label };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** "YYYY-MM-DDTHH:mm:ss": the day as MM shows it, the time of day the entry was made (local) */
function occurredAt(wdate: string, zdate: number | string | null): string {
  const ms = Number(zdate);
  const d = Number.isFinite(ms) && ms > 0 ? new Date(ms) : null;
  const time = d ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : '12:00:00';
  return `${wdate.slice(0, 10)}T${time}`;
}

const tiyn = (amount: number | string | null, zmoney?: string | null) => {
  const n = Number(amount);
  const v = Number.isFinite(n) && amount !== null && amount !== '' ? n : Number(String(zmoney ?? '').replace(',', '.'));
  return Number.isFinite(v) ? Math.round(Math.abs(v) * 100) : 0;
};

/** Section of a QRych key for the summary: income keys are sections themselves. */
export const sectionOf = (key: string) => (key.startsWith('income.') ? key : key.split('.')[0]);

export function parseMm(
  categories: MmCategory[],
  operations: MmOperation[],
  alreadyImported: ReadonlySet<string> = new Set(),
): { transactions: MmTransaction[]; summary: MmSummary } {
  const cats = new Map(categories.map((c) => [String(c.uid), c]));
  const summary: MmSummary = {
    from: null,
    to: null,
    expense: { count: 0, sum: 0 },
    income: { count: 0, sum: 0 },
    skipped: { adjustments: 0, afterCutoff: 0, deleted: 0, service: 0, otherCurrency: 0 },
    otherCurrencies: [],
    already: 0,
    bySection: [],
    unmapped: [],
  };
  const sections = new Map<string, { count: number; sum: number }>();
  const unmapped = new Map<string, { count: number; key: string }>();
  const out: MmTransaction[] = [];

  for (const op of operations) {
    if (Number(op.isDel ?? 0) !== 0) {
      summary.skipped.deleted++;
      continue;
    }
    const type = String(op.doType);
    if (type !== '0' && type !== '1') {
      summary.skipped.service++;
      continue;
    }
    if (String(op.ctgUid) === ADJUSTMENT) {
      summary.skipped.adjustments++;
      continue;
    }
    if (!op.wdate || op.wdate.slice(0, 10) >= MM_CUTOFF) {
      summary.skipped.afterCutoff++;
      continue;
    }
    if (op.currencyUid && op.currencyUid !== KZT) {
      summary.skipped.otherCurrency++;
      if (!summary.otherCurrencies.includes(op.currencyUid)) summary.otherCurrencies.push(op.currencyUid);
      continue;
    }
    if (alreadyImported.has(String(op.uid))) {
      summary.already++;
      continue;
    }
    const kind = type === '0' ? 'income' : 'expense';
    const note = (op.note ?? '').trim();
    const { key, unmapped: label } = mapCategory(cats, op.ctgUid == null ? null : String(op.ctgUid), kind, note);
    const tx: MmTransaction = {
      externalId: String(op.uid),
      kind,
      occurredAt: occurredAt(op.wdate, op.zdate),
      total: tiyn(op.amount, op.zmoney),
      note: note || null,
      categoryKey: key,
      type: kind === 'expense' && note ? typeWithin(guessType(note), key) : null,
    };
    out.push(tx);
    summary[kind].count++;
    summary[kind].sum += tx.total;
    const day = tx.occurredAt.slice(0, 10);
    if (!summary.from || day < summary.from) summary.from = day;
    if (!summary.to || day > summary.to) summary.to = day;
    const sec = sections.get(sectionOf(key)) ?? { count: 0, sum: 0 };
    sec.count++;
    sec.sum += tx.total;
    sections.set(sectionOf(key), sec);
    if (label) {
      const u = unmapped.get(label) ?? { count: 0, key };
      u.count++;
      unmapped.set(label, u);
    }
  }
  summary.bySection = [...sections.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.sum - a.sum);
  summary.unmapped = [...unmapped.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.count - a.count);
  return { transactions: out, summary };
}
