// Dates are local wall-clock strings "YYYY-MM-DDTHH:mm:ss" (see schema.ts).
// Every formatter takes the locale (`useLocale()` in components): React Compiler memoizes a call by
// its arguments, so a locale read inside would leave Russian dates on screen after switching to English.
import { locale } from '@/i18n';

const pad = (n: number) => String(n).padStart(2, '0');

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Locale-aware date text with a cached Intl formatter (creating one is costly on Hermes). */
export function formatDate(d: Date, options: Intl.DateTimeFormatOptions, loc: string = locale()): string {
  const key = loc + JSON.stringify(options);
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(loc, options);
    formatters.set(key, f);
  }
  // ru-RU appends " г." to years
  return f.format(d).replace(/\s*г\.$/, '');
}

export function toLocalIso(d: Date): string {
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

export function fromLocalIso(s: string): Date {
  const [date, time = '00:00:00'] = s.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm, ss] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, ss || 0);
}

/** The same local time on another day. */
export function withDay(iso: string, day: Date): string {
  const next = fromLocalIso(iso);
  next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  return toLocalIso(next);
}

/** "2026-10" */
export type MonthKey = string;

export const monthKey = (d: Date): MonthKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function shiftMonth(key: MonthKey, delta: number): MonthKey {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Октябрь" or "Октябрь 2025" for other years */
export function formatMonth(key: MonthKey, loc: string = locale()): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const opts: Intl.DateTimeFormatOptions =
    y === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' };
  return capitalize(formatDate(d, opts, loc));
}

export const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "30 октября, чт" */
export function formatDay(iso: string, loc: string = locale()): string {
  const d = fromLocalIso(iso);
  const day = formatDate(d, { day: 'numeric', month: 'long' }, loc);
  const weekday = formatDate(d, { weekday: 'short' }, loc);
  return `${day}, ${weekday}`;
}

/** Pieces of a day header for "YYYY-MM-DD": "02", "Понедельник", "ноябрь 2026". */
export function dayParts(day: string, loc: string = locale()) {
  const d = fromLocalIso(day);
  const weekday = d.getDay();
  return {
    day: pad(d.getDate()),
    weekday: capitalize(formatDate(d, { weekday: 'long' }, loc)),
    monthYear: formatDate(d, { month: 'long', year: 'numeric' }, loc),
    weekend: weekday === 0 || weekday === 6,
  };
}

/** "30 октября 2026, 17:08" */
export function formatDateTime(iso: string, loc: string = locale()): string {
  const d = fromLocalIso(iso);
  const date = formatDate(d, { day: 'numeric', month: 'long', year: 'numeric' }, loc);
  return `${date}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const SHORT_MONTHS: Record<string, string[]> = {
  // Intl gives "авг.", "сент.", "нояб." and the genitive "мая" — uneven under chart bars
  'ru-RU': ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
  'en-US': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

/** "2026-08" → "авг" / "Aug": three letters for every month, for chart labels. */
export function shortMonth(key: MonthKey, loc: string = locale()): string {
  const m = Number(key.slice(5, 7)) - 1;
  return (SHORT_MONTHS[loc] ?? SHORT_MONTHS['ru-RU'])[m];
}

/** "дек 2022" / "Dec 2022" */
export const shortMonthYear = (key: MonthKey, loc: string = locale()) => `${shortMonth(key, loc)} ${key.slice(0, 4)}`;
