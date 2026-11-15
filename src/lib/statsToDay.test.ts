// «Usually by this day» on the synthetic history of docs/STATS_USUAL_BY_DAY.md (section 9, fixture M) with
// Artyom's decisions (section 12): Д1 fixed categories count as usual until paid, Д2–Д3 badges.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const s = await import('./stats');

const T = 100;
// 20 rent, 21 utilities (both fixed, section 2); 10 groceries (section 1); 3 clothes (section 3)
const ROOT: Record<number, number> = { 10: 1, 20: 2, 21: 2, 3: 3 };
const rootOf = (id: number) => ROOT[id] ?? null;
const isFixed = (id: number) => rootOf(id) === 2;

const MONTHS = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
const DAYS: Record<string, number> = { '2026-05': 31, '2026-06': 30, '2026-07': 31, '2026-08': 31, '2026-09': 30, '2026-10': 31 };
const UTILITIES: Record<string, number> = { '2026-05': 18, '2026-06': 22, '2026-07': 12, '2026-08': 25, '2026-09': 10, '2026-10': 13 };
const CLOTHES: Record<string, [number, number]> = { '2026-06': [5, 12_000], '2026-08': [20, 30_000], '2026-10': [8, 18_000] };

/** Fixture M by day `maxDay` (31 = the whole month): totals and sums per month. */
function history(maxDay = 31) {
  const sums: { unit: string; categoryId: number; sum: number }[] = [];
  for (const unit of MONTHS) {
    const add = (categoryId: number, day: number, tenge: number) => {
      if (day <= maxDay) sums.push({ unit, categoryId, sum: tenge * T });
    };
    add(20, 1, 150_000);
    for (let d = 1; d <= DAYS[unit]; d++) add(10, d, 3_000);
    add(21, UTILITIES[unit], 24_000);
    if (CLOTHES[unit]) add(3, ...CLOTHES[unit]);
  }
  const totals = new Map<string, number>();
  for (const r of sums) totals.set(r.unit, (totals.get(r.unit) ?? 0) + r.sum);
  return { totals, sums };
}

const full = history();
const usual = s.usualLevel(MONTHS, full.totals, full.sums, rootOf, isFixed)!;
const by14 = history(14);
const toDay = s.usualToDay(usual, by14.totals, by14.sums, rootOf, isFixed);

/** November by the 14th: rent 1st, groceries 3 000 a day, plus what the case adds. */
function november(extra: [number, number][] = [], { rent = true, groceries = 42_000 } = {}) {
  const byCat = new Map<number | null, number>();
  const add = (c: number, tenge: number) => byCat.set(c, (byCat.get(c) ?? 0) + tenge * T);
  if (rent) add(20, 150_000);
  add(10, groceries);
  for (const [c, tenge] of extra) add(c, tenge);
  const fact = [...byCat.values()].reduce((a, x) => a + x, 0);
  return { fact, byCat };
}

const pct = (d: number | null) => (d == null ? null : Math.round(d * 100));

describe('the levels of fixture M', () => {
  it('usual month and usual by the 14th, as the table says', () => {
    expect(s.roundLevel(usual.total)).toBe(276_000 * T);
    expect(s.roundLevel(toDay.total)).toBe(209_000 * T);
    expect(toDay.byCategory.get(10)).toBe(42_000 * T);
    expect(toDay.byCategory.get(21)).toBe(12_000 * T);
    expect(toDay.byCategory.get(3)).toBe(5_000 * T);
    // never above the usual level: a month with nothing yet counts as zero
    expect(toDay.total).toBeLessThanOrEqual(usual.total);
  });

  it('by the 7th and by the 29th', () => {
    const at = (d: number) => {
      const h = history(d);
      return s.roundLevel(s.usualToDay(usual, h.totals, h.sums, rootOf, isFixed).total);
    };
    expect(at(7)).toBe(173_000 * T);
    expect(at(29)).toBe(271_000 * T);
  });
});

describe('the total of an unfinished month (Д1: fixed not paid yet counts as usual)', () => {
  const total = (n: ReturnType<typeof november>) => pct(s.shownChange(s.factWithFixed(n.fact, n.byCat, toDay.byCategory, isFixed), toDay.total));

  it('M1: an ordinary November is near usual; utilities not paid yet count as usual by the 14th', () => {
    const n = november();
    expect(n.fact).toBe(192_000 * T);
    expect(total(n)).toBe(-2);
  });

  it('M5: rent not paid by the 14th does not make the month −80%', () => {
    const n = november([], { rent: false });
    expect(n.fact).toBe(42_000 * T);
    expect(total(n)).toBe(-2);
  });

  it('M2, M3: clothes on the 3rd and utilities on the 12th move the total a little', () => {
    expect(total(november([[3, 27_000]]))).toBe(11);
    expect(total(november([[21, 24_000]]))).toBe(3);
  });
});

describe('the forecast «выйдет ~X»', () => {
  const forecast = (n: ReturnType<typeof november>, everyday = false) =>
    s.roundLevel(s.forecastToDay({ fact: n.fact, factByCategory: n.byCat, usual, toDay, isFixed, everyday }));

  it('M1 and M5: what is paid, what usually comes after the 14th, fixed at least as usual', () => {
    expect(forecast(november())).toBe(271_000 * T);
    expect(forecast(november([], { rent: false }))).toBe(271_000 * T);
  });

  it('M4: more groceries by now — more by the month end', () => {
    expect(forecast(november([], { groceries: 60_000 }))).toBe(289_000 * T);
  });

  it('everyday mode: only the everyday part', () => {
    // groceries 42 000 + (usual everyday 102 000 − by the 14th 47 000)
    expect(forecast(november(), true)).toBe(97_000 * T);
  });

  it('M2: clothes bought on the 3rd add to the forecast once, not tripled by a pace', () => {
    // 219 000 recorded, utilities still to come: 42 000 + 27 000 + 55 000 + 174 000
    expect(forecast(november([[3, 27_000]]))).toBe(298_000 * T);
  });
});

describe('category badges by the 14th (Д2, Д3; in tenge)', () => {
  const badge = (c: number, tenge: number) => s.toDayBadge(tenge * T, toDay.byCategory.get(c), toDay.spreadCategory.get(c));

  it('M4: groceries far beyond any month by the 14th — ↑ 18 000', () => {
    expect(badge(10, 60_000)).toBe(18_000 * T);
    expect(badge(10, 42_000)).toBeNull();
  });

  it('M2: a rare purchase (clothes by the 14th in 2 months of 6) waits for the month end', () => {
    expect(toDay.spreadCategory.get(3)).toEqual({ with: 2, min: 0, max: 18_000 * T });
    expect(badge(3, 27_000)).toBeNull();
  });

  it('M3: utilities paid on the 12th are within what the 14th has seen', () => {
    expect(badge(21, 24_000)).toBeNull();
  });
});

describe('percent as shown', () => {
  it('rounds the level as on screen and the fact to the tenge', () => {
    expect(pct(s.shownChange(192_000 * T, 209_444 * T))).toBe(-8);
    expect(s.shownChange(100 * T, 0)).toBeNull();
    expect(s.shownChange(100 * T, null)).toBeNull();
  });

  it('a finished month badge by the shown numbers', () => {
    // clothes 27 000 against the usual 10 000 a month: ↑ 170%
    expect(pct(s.shownBadge(27_000 * T, usual.byCategory.get(3)))).toBe(170);
    expect(s.shownBadge(12_120 * T, 8_700 * T)).toBeNull();
  });
});

describe('the window a year is compared over', () => {
  it('from 1 January to today in both years', () => {
    expect(s.yearWindow(2026, new Date(2026, 1, 14), '2025-01-01')).toEqual({
      cur: { start: '2026-01-01', end: '2026-02-15' },
      prev: { start: '2025-01-01', end: '2025-02-15' },
      fromMonth: 1,
    });
  });

  it('from the first full month when history starts in the year before', () => {
    expect(s.yearWindow(2026, new Date(2026, 10, 14), '2025-06-20')?.cur.start).toBe('2026-07-01');
    expect(s.yearWindow(2026, new Date(2026, 10, 14), '2025-06-03')?.prev.start).toBe('2025-06-01');
  });

  it('a whole finished year; the 29th of February is the 28th the year before', () => {
    expect(s.yearWindow(2025, new Date(2027, 0, 5), '2020-01-01')).toMatchObject({ cur: { start: '2025-01-01', end: '2026-01-01' } });
    expect(s.yearWindow(2028, new Date(2028, 1, 29), '2020-01-01')).toMatchObject({ cur: { end: '2028-03-01' }, prev: { end: '2027-03-01' } });
  });

  it('none without history the year before', () => {
    expect(s.yearWindow(2026, new Date(2026, 10, 14), '2026-02-01')).toBeNull();
    expect(s.yearWindow(2026, new Date(2026, 10, 14), null)).toBeNull();
  });
});

describe('days of the week: an average day, everyday only', () => {
  it('divides by how many such days the period has and leaves rent out', () => {
    // November 2026: Sunday the 1st, five Sundays and Mondays, four of the rest
    const rows = [
      { unit: '2026-11-02', categoryId: 20, sum: 150_000 * T }, // rent on a Monday: fixed, left out
      { unit: '2026-11-02', categoryId: 10, sum: 5_000 * T },
      { unit: '2026-11-09', categoryId: 10, sum: 5_000 * T },
      { unit: '2026-11-07', categoryId: 3, sum: 8_000 * T }, // a Saturday
    ];
    const avg = s.weekdayAverages(rows, '2026-11-01', '2026-12-01', isFixed);
    expect(avg[0]).toBe(2_000 * T); // 10 000 over five Mondays
    expect(avg[5]).toBe(2_000 * T); // 8 000 over four Saturdays
    expect(avg[6]).toBe(0);
  });

  it('a weekday the period does not have yet is null', () => {
    expect(s.weekdayAverages([], '2026-11-02', '2026-11-04', isFixed)).toEqual([0, 0, null, null, null, null, null]);
  });
});
