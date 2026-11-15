// Pure helpers of the Stats tab and the category screen: roll-ups, the usual level, fixed vs everyday,
// forecasts, chart steps. No database and no React here, so all of it is tested on synthetic numbers.
import type { CategoryIndex } from '@/hooks/useCategories';

import { monthsBetween } from './period';

export type Bucket = { id: number | null; sum: number };

/** Sums per category rolled up to their top-level category, biggest first. */
export function rollUp(sums: { categoryId: number | null; sum: number }[], cats: Pick<CategoryIndex, 'rootOf'>): Bucket[] {
  const roots = new Map<number | null, number>();
  for (const s of sums) {
    const root = s.categoryId != null ? (cats.rootOf(s.categoryId)?.id ?? null) : null;
    roots.set(root, (roots.get(root) ?? 0) + s.sum);
  }
  return [...roots.entries()].map(([id, sum]) => ({ id, sum })).sort((a, b) => b.sum - a.sum);
}

export const percent = (part: number, total: number) => {
  const p = total ? (part / total) * 100 : 0;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};

/** Stats show whole tenge (exact amounts are in the operations): tiyn rounded to a tenge. */
export const wholeTenge = (tiyn: number) => Math.round(tiyn / 100) * 100;

/**
 * Levels (usual, averages, "~X a month") are estimates: to 1 000 ₸ from 10 000 ₸, to 100 ₸ below.
 * Sums actually spent stay exact to the tenge.
 */
export function roundLevel(tiyn: number): number {
  const step = Math.abs(tiyn) >= 1_000_000 ? 100_000 : 10_000;
  return Math.round(tiyn / step) * step;
}

/** The first day of history after the 5th leaves its month incomplete: averages skip that month. */
export const PARTIAL_FIRST_MONTH_AFTER_DAY = 5;
/** The month of the first operation if it is incomplete ("YYYY-MM"), else null. */
export const partialFirstMonth = (firstDay: string | null) =>
  firstDay && Number(firstDay.slice(8, 10)) > PARTIAL_FIRST_MONTH_AFTER_DAY ? firstDay.slice(0, 7) : null;

/** Millions are shortened: 956_234_500 tiyn → "9,56" (with the locale's decimal mark); null below a million tenge. */
export function millions(tiyn: number, loc: string): string | null {
  const tenge = Math.abs(tiyn) / 100;
  if (tenge < 1_000_000) return null;
  const m = tenge / 1_000_000;
  const digits = m >= 100 ? 0 : m >= 10 ? 1 : 2;
  const text = m.toFixed(digits).replace(/\.?0+$/, '');
  return (tiyn < 0 ? '−' : '') + (loc.startsWith('ru') ? text.replace('.', ',') : text);
}

// ---------- "the rest" slice ----------

/** Below this share of the total a category goes into "the rest" of the donut. */
export const SMALL_SHARE = 0.03;

/**
 * Splits buckets into the ones the donut shows and the small ones it folds into "the rest" (one gray
 * slice). Folding needs at least two small ones: a single small slice is shown as itself.
 */
export function foldSmall<T extends { sum: number }>(buckets: T[], total: number, share = SMALL_SHARE): { shown: T[]; rest: T[] } {
  if (total <= 0) return { shown: buckets, rest: [] };
  const small = buckets.filter((b) => b.sum / total < share);
  if (small.length < 2) return { shown: buckets, rest: [] };
  return { shown: buckets.filter((b) => b.sum / total >= share), rest: small };
}

// ---------- the usual level ----------

/** Units before the selected one the usual level is taken over: 6 months, 8 weeks, a year. */
export const USUAL_UNITS = { month: 6, week: 8 } as const;
/** With fewer units that have data there is nothing to compare with. */
export const MIN_USUAL_UNITS = 3;

export type UnitSums = { unit: string; categoryId: number | null; sum: number }[];

export type Usual = {
  /** units the level stands on: the ones with any data */
  units: string[];
  /** what a unit usually costs in all */
  total: number;
  /** ...of it fixed (rent, subscriptions) */
  fixed: number;
  /** usual level of each top-level category (null = uncategorized) */
  byRoot: Map<number | null, number>;
  /** usual level of each category as booked (subcategories, a section itself) */
  byCategory: Map<number | null, number>;
};

/**
 * The usual level: the average over the units before the selected one, counting only units that
 * have any data (a month before the history starts says nothing about it). Null with fewer than
 * `min` such units. units: the candidate units, oldest first; totals: what was paid per unit;
 * sums: item sums per unit and category.
 */
export function usualLevel(
  units: string[],
  totals: Map<string, number>,
  sums: UnitSums,
  rootOf: (id: number) => number | null,
  isFixed: (categoryId: number) => boolean,
  min = MIN_USUAL_UNITS,
): Usual | null {
  const counted = units.filter((u) => (totals.get(u) ?? 0) > 0);
  if (counted.length < Math.max(1, min)) return null;
  return levelOver(counted, totals, sums, rootOf, isFixed);
}

/** The average of the given units, each counted even where it has nothing (zero). */
function levelOver(
  counted: string[],
  totals: Map<string, number>,
  sums: UnitSums,
  rootOf: (id: number) => number | null,
  isFixed: (categoryId: number) => boolean,
): Usual {
  const inside = new Set(counted);
  const n = counted.length;
  const total = counted.reduce((a, u) => a + (totals.get(u) ?? 0), 0) / n;
  const byRoot = new Map<number | null, number>();
  const byCategory = new Map<number | null, number>();
  let fixed = 0;
  for (const s of sums) {
    if (!inside.has(s.unit)) continue;
    const root = s.categoryId == null ? null : rootOf(s.categoryId);
    byRoot.set(root, (byRoot.get(root) ?? 0) + s.sum / n);
    byCategory.set(s.categoryId, (byCategory.get(s.categoryId) ?? 0) + s.sum / n);
    if (s.categoryId != null && isFixed(s.categoryId)) fixed += s.sum / n;
  }
  return { units: counted, total, fixed, byRoot, byCategory };
}

/** Fixed part of each unit (items in fixed categories), for "everyday = total − fixed". */
export function fixedByUnit(sums: UnitSums, isFixed: (categoryId: number) => boolean) {
  const out = new Map<string, number>();
  for (const s of sums) {
    if (s.categoryId != null && isFixed(s.categoryId)) out.set(s.unit, (out.get(s.unit) ?? 0) + s.sum);
  }
  return out;
}

/** Relative change against the usual level: −0.04 = 4% less; null when there is no usual level. */
export const change = (current: number, usual: number | null | undefined) => (usual && usual > 0 ? (current - usual) / usual : null);

/** Deviation badges of categories: only a big enough change by a big enough amount. */
export const BADGE_MIN_CHANGE = 0.25;
/** 5 000 ₸ in tiyn: a smaller difference is noise however big the percent */
export const BADGE_MIN_DIFF = 500_000;

/** A category's change worth a badge (↑ 38%, ↓ 45%), or null. */
export function badge(current: number, usual: number | null | undefined, minChange = BADGE_MIN_CHANGE, minDiff = BADGE_MIN_DIFF) {
  if (usual == null || usual <= 0) return null;
  const d = change(current, usual);
  return d != null && Math.abs(d) >= minChange && Math.abs(current - usual) >= minDiff ? d : null;
}

/**
 * The subcategory that moved the category most against its own usual level: the biggest growth in
 * tenge when the category grew, the biggest drop when it fell. Null when nothing moved that way.
 */
export function biggestMover(
  subs: { categoryId: number | null; sum: number }[],
  usual: Map<number | null, number>,
  ids: (number | null)[],
  direction: 1 | -1,
): number | null {
  const current = new Map(subs.map((s) => [s.categoryId, s.sum]));
  let best: number | null = null;
  let bestDelta = 0;
  for (const id of ids) {
    const delta = ((current.get(id) ?? 0) - (usual.get(id) ?? 0)) * direction;
    if (delta > bestDelta && id != null) {
      best = id;
      bestDelta = delta;
    }
  }
  return best;
}

// ---------- «usually by this day» (docs/STATS_USUAL_BY_DAY.md) ----------

/** How a category stood in the usual units by this day: in how many it had anything, its least and its most. */
export type Spread = { with: number; min: number; max: number };

export type UsualToDay = Usual & { spreadRoot: Map<number | null, Spread>; spreadCategory: Map<number | null, Spread> };

/**
 * What the usual units had by day d (totals and sums already cut to it), averaged over the same units as the
 * usual level: a unit with nothing yet counts as zero, so this is never above the usual level.
 */
export function usualToDay(
  usual: Usual,
  totals: Map<string, number>,
  sums: UnitSums,
  rootOf: (id: number) => number | null,
  isFixed: (categoryId: number) => boolean,
): UsualToDay {
  const level = levelOver(usual.units, totals, sums, rootOf, isFixed);
  const inside = new Set(usual.units);
  const perRoot = new Map<number | null, Map<string, number>>();
  const perCategory = new Map<number | null, Map<string, number>>();
  const add = (m: Map<number | null, Map<string, number>>, key: number | null, unit: string, sum: number) => {
    const units = m.get(key) ?? new Map<string, number>();
    units.set(unit, (units.get(unit) ?? 0) + sum);
    m.set(key, units);
  };
  for (const r of sums) {
    if (!inside.has(r.unit)) continue;
    add(perRoot, r.categoryId == null ? null : rootOf(r.categoryId), r.unit, r.sum);
    add(perCategory, r.categoryId, r.unit, r.sum);
  }
  const spread = (m: Map<number | null, Map<string, number>>) =>
    new Map(
      [...m].map(([key, byUnit]) => {
        const values = usual.units.map((u) => byUnit.get(u) ?? 0);
        return [key, { with: values.filter((v) => v > 0).length, min: Math.min(...values), max: Math.max(...values) }] as const;
      }),
    );
  return { ...level, spreadRoot: spread(perRoot), spreadCategory: spread(perCategory) };
}

/**
 * A change as it reads on the screen: the fact to the tenge against the level rounded as shown, so it can be
 * checked by hand (−8% = 192 000 against «обычно к 14-му — 209 000»). Null when the level is nothing.
 */
export function shownChange(fact: number, level: number | null | undefined): number | null {
  if (level == null) return null;
  const shown = roundLevel(level);
  return shown > 0 ? (wholeTenge(fact) - shown) / shown : null;
}

/** A category's badge against a usual level, by the numbers as shown (a finished period). */
export function shownBadge(fact: number, level: number | null | undefined, minChange = BADGE_MIN_CHANGE, minDiff = BADGE_MIN_DIFF): number | null {
  const d = shownChange(fact, level);
  if (d == null || level == null) return null;
  return Math.abs(d) >= minChange && Math.abs(wholeTenge(fact) - roundLevel(level)) >= minDiff ? d : null;
}

/**
 * A category's badge in an unfinished period, as a difference in tiyn (shown in tenge): only when the category
 * had something by this day in at least three usual units (a rare purchase is judged by the month's end, Д2) and
 * the fact is outside what those units had by this day (a bill paid on another day is not news, Д3).
 */
export function toDayBadge(fact: number, level: number | null | undefined, spread: Spread | undefined, minChange = BADGE_MIN_CHANGE, minDiff = BADGE_MIN_DIFF): number | null {
  if (!spread || level == null || spread.with < MIN_USUAL_UNITS) return null;
  if (fact >= spread.min && fact <= spread.max) return null;
  const shown = roundLevel(level);
  if (shown <= 0) return null;
  const diff = wholeTenge(fact) - shown;
  return Math.abs(diff / shown) >= minChange && Math.abs(diff) >= minDiff ? diff : null;
}

/** Fixed categories found in the usual level or in the fact. */
const fixedKeys = (a: Map<number | null, number>, b: Map<number | null, number>, isFixed: (id: number) => boolean) =>
  [...new Set([...a.keys(), ...b.keys()])].filter((c): c is number => c != null && isFixed(c));

/**
 * The fact of an unfinished period to compare by this day: a fixed category not paid yet (rent after the 7th)
 * counts as usual by this day, so its date does not swing the total (Д1).
 */
export function factWithFixed(
  fact: number,
  factByCategory: Map<number | null, number>,
  usualByCategory: Map<number | null, number>,
  isFixed: (id: number) => boolean,
): number {
  let add = 0;
  for (const c of fixedKeys(usualByCategory, factByCategory, isFixed)) add += Math.max(0, (usualByCategory.get(c) ?? 0) - (factByCategory.get(c) ?? 0));
  return fact + add;
}

/**
 * Where an unfinished month ends up: what is paid, plus what usually comes in the days left (levels as shown), with
 * each fixed category at least at its usual level (Д1). everyday: only the everyday part (the chart's mode). Never
 * below what is already recorded.
 */
export function forecastToDay({
  fact,
  factByCategory,
  usual,
  toDay,
  isFixed,
  everyday = false,
}: {
  fact: number;
  factByCategory: Map<number | null, number>;
  usual: Usual;
  toDay: Usual;
  isFixed: (id: number) => boolean;
  everyday?: boolean;
}): number {
  const fixed = fixedKeys(usual.byCategory, factByCategory, isFixed);
  const factFixed = fixed.reduce((a, c) => a + (factByCategory.get(c) ?? 0), 0);
  const factEveryday = Math.max(0, fact - factFixed);
  const rest = Math.max(0, roundLevel(Math.max(0, usual.total - usual.fixed)) - roundLevel(Math.max(0, toDay.total - toDay.fixed)));
  if (everyday) return factEveryday + rest;
  const fixedPart = fixed.reduce((a, c) => a + Math.max(factByCategory.get(c) ?? 0, usual.byCategory.get(c) ?? 0), 0);
  return Math.max(fact, factEveryday + rest + fixedPart);
}

type DayRange = { start: string; end: string };

/**
 * The dates a year is compared over with the one before (docs, 2.4): from 1 January — or, when history starts in the
 * year before, the first day of its first full month — to the end of the year, or to today in an unfinished one
 * (29 February → 28th). [start, end) day keys of both years; null when the year before has no history.
 */
export function yearWindow(year: number, today: Date, firstDay: string | null): { cur: DayRange; prev: DayRange; fromMonth: number } | null {
  if (!firstDay || Number(firstDay.slice(0, 4)) >= year || today.getFullYear() < year) return null;
  let fromMonth = 1;
  if (Number(firstDay.slice(0, 4)) === year - 1) {
    const m = Number(firstDay.slice(5, 7));
    fromMonth = Number(firstDay.slice(8, 10)) > PARTIAL_FIRST_MONTH_AFTER_DAY ? m + 1 : m;
    if (fromMonth > 12) return null;
  }
  const finished = today.getFullYear() > year;
  const [m, d] = finished ? [12, 31] : [today.getMonth() + 1, today.getDate()];
  if (m < fromMonth) return null;
  const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  // the day after the last one of the window, in a year that may not have the 29th of February
  const after = (y: number) => key(new Date(y, m - 1, Math.min(d, new Date(y, m, 0).getDate()) + 1));
  const from = (y: number) => `${y}-${String(fromMonth).padStart(2, '0')}-01`;
  return { cur: { start: from(year), end: after(year) }, prev: { start: from(year - 1), end: after(year - 1) }, fromMonth };
}

// ---------- the current, unfinished month ----------

/** A forecast is shown from this day of the month on; before it the pace means nothing yet. */
export const FORECAST_FROM_DAY = 7;

/**
 * Where the unfinished period ends up at the current pace: fixed spending at its usual level (or what
 * is already paid, if more), everyday spending as spent so far per day times the days of the period.
 */
export function forecast({
  total,
  fixed,
  usualFixed,
  elapsed,
  days,
}: {
  total: number;
  fixed: number;
  usualFixed: number | null | undefined;
  elapsed: number;
  days: number;
}): number {
  const everyday = Math.max(0, total - fixed);
  return Math.max(fixed, usualFixed ?? 0) + (everyday / Math.max(1, elapsed)) * days;
}

/**
 * Forecast of the current month for the trend chart, whatever period is selected: its fixed part at
 * the level of the months before it that have data (up to six), everyday at the pace. Null before the
 * FORECAST_FROM_DAY-th day. everyday: only the everyday part is charted.
 */
export function monthForecast(
  month: string,
  totals: Map<string, number>,
  fixed: Map<string, number>,
  today: Date,
  everyday = false,
): number | null {
  const day = today.getDate();
  if (day < FORECAST_FROM_DAY) return null;
  const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const before = monthsBetween(shiftMonthKey(month, -USUAL_UNITS.month) + '-01', `${month}-01`).filter((m) => (totals.get(m) ?? 0) > 0);
  const usualFixed = before.length ? before.reduce((a, m) => a + (fixed.get(m) ?? 0), 0) / before.length : null;
  const total = totals.get(month) ?? 0;
  // nothing recorded yet: a forecast would be the usual fixed part alone, which reads as a real pace
  if (total === 0) return null;
  const paidFixed = fixed.get(month) ?? 0;
  if (everyday) return (Math.max(0, total - paidFixed) / day) * days;
  return forecast({ total, fixed: paidFixed, usualFixed, elapsed: day, days });
}

const shiftMonthKey = (month: string, delta: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// ---------- long periods ----------

export type Step = 'month' | 'quarter' | 'year';

/** Chart step that keeps the bars readable: months up to 2 years, quarters up to 8, then years. */
export function chartStep(months: number): Step {
  if (months <= 24) return 'month';
  if (months <= 96) return 'quarter';
  return 'year';
}

/** "2026-10" → its bucket key for the step: "2026-10", "2026-Q4", "2026". */
export function stepKey(month: string, step: Step): string {
  if (step === 'month') return month;
  if (step === 'year') return month.slice(0, 4);
  return `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;
}

/** Months of a bucket key ("2026-Q4" → Oct–Dec), for opening the bucket as a period. */
export function stepRange(key: string): { start: string; end: string } {
  const y = Number(key.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, '0');
  const at = (year: number, month: number) => (month > 12 ? `${year + 1}-01-01` : `${year}-${pad(month)}-01`);
  if (key.length === 4) return { start: `${y}-01-01`, end: `${y + 1}-01-01` };
  if (key[5] === 'Q') {
    const q = Number(key[6]);
    return { start: at(y, q * 3 - 2), end: at(y, q * 3 + 1) };
  }
  const m = Number(key.slice(5, 7));
  return { start: at(y, m), end: at(y, m + 1) };
}

export type StepBar = { key: string; year: string; value: number; partial: boolean; months: string[] };

/**
 * The period's months summed into bars of the step, oldest first. A bar holding the current month is
 * partial (drawn as an outline); empty buckets inside the period stay as bars, so gaps show.
 */
export function stepBars(start: string, end: string, totals: Map<string, number>, step: Step, currentMonth: string): StepBar[] {
  const bars = new Map<string, StepBar>();
  for (const m of monthsBetween(start, end)) {
    const key = stepKey(m, step);
    let bar = bars.get(key);
    if (!bar) bars.set(key, (bar = { key, year: m.slice(0, 4), value: 0, partial: false, months: [] }));
    bar.value += totals.get(m) ?? 0;
    bar.months.push(m);
    if (m === currentMonth) bar.partial = true;
  }
  return [...bars.values()];
}

/** Average of the months that have data (> 0), or null when none has. */
export function monthlyAverage(months: string[], totals: Map<string, number>): number | null {
  const withData = months.filter((m) => (totals.get(m) ?? 0) > 0);
  if (!withData.length) return null;
  return withData.reduce((a, m) => a + (totals.get(m) ?? 0), 0) / withData.length;
}

export type YearAverage = { year: string; avg: number; months: number; full: boolean };

/** A year with fewer full months with data says little about its average month: left out. */
export const MIN_YEAR_MONTHS = 3;

/**
 * Average month of each year, over its full months that have data. full: all twelve months of the
 * year are full months of the period (a year cut by the period or still going is not).
 */
export function yearlyAverages(fullMonthKeys: string[], totals: Map<string, number>): YearAverage[] {
  const byYear = new Map<string, string[]>();
  for (const m of fullMonthKeys) byYear.set(m.slice(0, 4), [...(byYear.get(m.slice(0, 4)) ?? []), m]);
  const out: YearAverage[] = [];
  for (const [year, months] of byYear) {
    const avg = monthlyAverage(months, totals);
    if (avg == null) continue;
    const withData = months.filter((m) => (totals.get(m) ?? 0) > 0).length;
    if (withData < MIN_YEAR_MONTHS) continue;
    out.push({ year, avg, months: withData, full: months.length === 12 });
  }
  return out.sort((a, b) => a.year.localeCompare(b.year));
}

/** At least this many full months make a year worth comparing as the last one. */
const MIN_LAST_YEAR_MONTHS = 3;

/**
 * "A month of 2026 against 2023": the first full year against the last year with enough full months.
 * Needs at least two full years in the period; null otherwise.
 */
export function yearsCompared(years: YearAverage[]): { from: YearAverage; to: YearAverage; change: number } | null {
  const full = years.filter((y) => y.full);
  if (full.length < 2) return null;
  const from = full[0];
  const to = [...years].reverse().find((y) => y.year > from.year && y.months >= MIN_LAST_YEAR_MONTHS);
  if (!to) return null;
  return { from, to, change: (to.avg - from.avg) / from.avg };
}

/** Lightness steps of one category color for its subcategories (as opacity over the card), biggest first. */
export function shades(count: number): number[] {
  if (count <= 1) return [1];
  return Array.from({ length: count }, (_, i) => 1 - (i / (count - 1)) * 0.65);
}

/** A year under a group too narrow for it (the first, short year of history): "’22". */
export function groupLabel(name: string, groupBars: number, allBars: number): string {
  const share = groupBars / Math.max(1, allBars);
  return /^\d{4}$/.test(name) && share < 0.12 && groupBars < 3 ? `’${name.slice(2)}` : name;
}

