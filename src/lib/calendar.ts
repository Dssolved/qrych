// Month grid for the date picker: weeks start on Monday, days outside the month are null.

/** Weeks of a month (month 0–11) as rows of 7: Date for each day of the month, null for the gaps. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  // Monday = 0 … Sunday = 6
  const lead = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(year, month, i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** Day after `max` (future days are not picked). */
export const isAfterDay = (d: Date, max: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()) > new Date(max.getFullYear(), max.getMonth(), max.getDate());
