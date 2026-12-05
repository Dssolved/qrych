// Kaspi deposit interest (wave 11, docs/ACCOUNTS.md «Депозит»): once a month on the daily balance, a month of 30
// days, a year of 360. Pure — the account's operations come in, tiyn come out.

/** "2026-12" */
type Month = string;

/** How an operation moved the deposit: when, and by how much in tiyn (+ in, − out). */
export type DepositMove = { at: string; delta: number };

const pad = (n: number) => String(n).padStart(2, '0');

export const daysInMonth = (month: Month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

/**
 * How many of Kaspi's 30 days each calendar day stands for: the 31st none (Kaspi's own example adds up only without
 * it); in February the last day the missing two or three — a guess until a real February accrual says otherwise.
 */
export function dayWeight(day: number, days: number): number {
  if (day > 30) return 0;
  if (day === days && days < 30) return 30 - days + 1;
  return 1;
}

/**
 * The interest of a month at the rate (hundredths of a percent a year: 14,1% = 1410). balanceNow: what is on the
 * deposit now, after every move; a day's balance is that minus what moved after the day ended, so days to come stand
 * at today's balance (the forecast: «what a withdrawal costs»). A balance below zero earns nothing.
 */
export function monthInterest(month: Month, rate: number, balanceNow: number, moves: DepositMove[]): number {
  const days = daysInMonth(month);
  const later = [...moves].sort((a, b) => (a.at < b.at ? 1 : -1));
  let tiynDays = 0;
  for (let day = 1; day <= days; day++) {
    const weight = dayWeight(day, days);
    if (!weight) continue;
    const end = `${month}-${pad(day)}T23:59:59`;
    let balance = balanceNow;
    for (const m of later) {
      if (m.at <= end) break;
      balance -= m.delta;
    }
    tiynDays += Math.max(balance, 0) * weight;
  }
  return Math.round((tiynDays * rate) / 10000 / 360);
}

/** The yearly rate with the interest added to the deposit every month: 14,1% → ≈ 15,05%. Hundredths of a percent in and out. */
export const effectiveRate = (rate: number) => Math.round(((1 + rate / 10000 / 12) ** 12 - 1) * 10000);
