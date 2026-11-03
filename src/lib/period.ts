// Analytics periods. A period is a half-open range of local wall-clock days [start, end),
// stored as "YYYY-MM-DD" strings so SQL can compare them with occurred_at directly.
import { locale } from '@/i18n';

import { formatDate } from './dates';

export type PeriodKind = 'week' | 'month' | 'year' | 'custom';

export type Period = {
  kind: PeriodKind;
  /** inclusive, "YYYY-MM-DD" */
  start: string;
  /** exclusive, "YYYY-MM-DD" */
  end: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The period of the given kind that contains `date`. Weeks start on Monday. */
export function periodAt(kind: Exclude<PeriodKind, 'custom'>, date: Date): Period {
  if (kind === 'week') {
    const monday = addDays(date, -((date.getDay() + 6) % 7));
    return { kind, start: dayKey(monday), end: dayKey(addDays(monday, 7)) };
  }
  if (kind === 'month') {
    return {
      kind,
      start: dayKey(new Date(date.getFullYear(), date.getMonth(), 1)),
      end: dayKey(new Date(date.getFullYear(), date.getMonth() + 1, 1)),
    };
  }
  return { kind, start: `${date.getFullYear()}-01-01`, end: `${date.getFullYear() + 1}-01-01` };
}

/** Custom range from two picked days (inclusive), in either order. */
export function customPeriod(a: Date, b: Date): Period {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return { kind: 'custom', start: dayKey(from), end: dayKey(addDays(to, 1)) };
}

export const lengthInDays = (p: Period) =>
  Math.round((parseDay(p.end).getTime() - parseDay(p.start).getTime()) / 86_400_000);

/** Next / previous period of the same kind; custom ranges move by their own length. */
export function shiftPeriod(p: Period, delta: number): Period {
  const start = parseDay(p.start);
  if (p.kind === 'week') return periodAt('week', addDays(start, 7 * delta));
  if (p.kind === 'month') return periodAt('month', new Date(start.getFullYear(), start.getMonth() + delta, 1));
  if (p.kind === 'year') return periodAt('year', new Date(start.getFullYear() + delta, 0, 1));
  const len = lengthInDays(p);
  return { kind: 'custom', start: dayKey(addDays(start, len * delta)), end: dayKey(addDays(parseDay(p.end), len * delta)) };
}

/** A period as one string ("month|2026-10-01|2026-11-01"), for keys; fromPeriodKey reads it back. */
export const periodKey = (p: Period) => `${p.kind}|${p.start}|${p.end}`;
export function fromPeriodKey(key: string): Period {
  const [kind, start, end] = key.split('|');
  return { kind: kind as PeriodKind, start, end };
}

/** Days of the period that already happened (for "per day" averages); at least 1. */
export function elapsedDays(p: Period, today = new Date()): number {
  const todayKey = dayKey(addDays(today, 1));
  const end = todayKey < p.end ? todayKey : p.end;
  if (end <= p.start) return 1;
  return Math.max(1, Math.round((parseDay(end).getTime() - parseDay(p.start).getTime()) / 86_400_000));
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Октябрь", "Октябрь 2025", "27 окт – 2 нояб", "2026", "1 – 15 окт" */
export function periodLabel(p: Period, loc: string = locale(), now = new Date()): string {
  const start = parseDay(p.start);
  const last = addDays(parseDay(p.end), -1);
  const thisYear = start.getFullYear() === now.getFullYear() && last.getFullYear() === now.getFullYear();
  if (p.kind === 'month') {
    return capitalize(formatDate(start, thisYear ? { month: 'long' } : { month: 'long', year: 'numeric' }, loc));
  }
  if (p.kind === 'year') return String(start.getFullYear());
  const short: Intl.DateTimeFormatOptions = thisYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
  if (dayKey(start) === dayKey(last)) return formatDate(start, short, loc);
  return `${formatDate(start, short, loc)} – ${formatDate(last, short, loc)}`;
}

/** Months in the trend chart. */
export const TREND_MONTHS = 12;

/**
 * Months for the trend chart and the one to highlight. The window stays anchored on the current
 * month, so tapping a bar only moves the highlight; it moves only when the selected month falls
 * out of it. A year shows its own twelve months, nothing highlighted.
 */
export function trendWindow(p: Period, today = new Date()): { months: string[]; active?: string } {
  if (p.kind === 'year') return { months: monthsEndingAt(p, 12) };
  const [selected] = monthsEndingAt(p, 1);
  const recent = monthsEndingAt(periodAt('month', today), TREND_MONTHS);
  return { months: recent.includes(selected) ? recent : monthsEndingAt(p, TREND_MONTHS), active: selected };
}

/** Month keys "YYYY-MM" for the `count` months ending with the month containing `end - 1 day`. */
export function monthsEndingAt(p: Period, count: number): string[] {
  const last = addDays(parseDay(p.end), -1);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(last.getFullYear(), last.getMonth() - (count - 1 - i), 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  });
}

/** "YYYY-MM" of a day key or a date-time string */
export const monthOf = (day: string) => day.slice(0, 7);

/** Month keys from the month of `start` to the month of `end - 1 day`, inclusive. */
export function monthsBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const last = monthOf(dayKey(addDays(parseDay(end), -1)));
  let [y, m] = start.split('-').map(Number);
  for (let key = monthOf(start); key <= last; ) {
    out.push(key);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    key = `${y}-${pad(m)}`;
  }
  return out;
}

/**
 * Months that lie wholly inside the period and are over by `today`: the ones a "per month" average
 * can stand on (a month that has only started, or is cut by the period's edge, would drag it down).
 */
export function fullMonths(p: Period, today = new Date()): string[] {
  const current = monthOf(dayKey(today));
  return monthsBetween(p.start, p.end).filter((m) => {
    const r = periodAt('month', parseDay(`${m}-01`));
    return r.start >= p.start && r.end <= p.end && m < current;
  });
}

/** Whether today falls inside the period: it is still going, its numbers are not final. */
export const isCurrent = (p: Period, today = new Date()) => dayKey(today) >= p.start && dayKey(today) < p.end;

/** From the first operation's day to today: "all time". */
export const allTimePeriod = (firstDay: string, today = new Date()): Period => customPeriod(parseDay(firstDay), today);

/** The custom period is all time: from the first operation to today. */
export const isAllTime = (p: Period, firstDay: string | null, today = new Date()) =>
  firstDay != null && p.kind === 'custom' && p.start === firstDay.slice(0, 10) && p.end === dayKey(addDays(today, 1));

/** The `count` periods of the same kind right before `p`, oldest first. */
export const periodsBefore = (p: Period, count: number): Period[] =>
  Array.from({ length: count }, (_, i) => shiftPeriod(p, i - count));
