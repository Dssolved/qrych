// Dates are local wall-clock strings "YYYY-MM-DDTHH:mm:ss" (see schema.ts).
import { locale } from '@/i18n';

const pad = (n: number) => String(n).padStart(2, '0');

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

/** "2026-10" */
export type MonthKey = string;

export const monthKey = (d: Date): MonthKey => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function shiftMonth(key: MonthKey, delta: number): MonthKey {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Октябрь" or "Октябрь 2025" for other years */
export function formatMonth(key: MonthKey): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const opts: Intl.DateTimeFormatOptions =
    y === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' };
  return capitalize(d.toLocaleDateString(locale(), opts).replace(/\s*г\.$/, ''));
}

export const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "30 октября, чт" */
export function formatDay(iso: string): string {
  const d = fromLocalIso(iso);
  const day = d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  const weekday = d.toLocaleDateString(locale(), { weekday: 'short' });
  return `${day}, ${weekday}`;
}

/** "30 октября 2026, 17:08" */
export function formatDateTime(iso: string): string {
  const d = fromLocalIso(iso);
  const date = d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');
  return `${date}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
