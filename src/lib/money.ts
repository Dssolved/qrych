// All amounts are integer tiyn: 1 ₸ = 100 tiyn.

export function toTiyn(tenge: number | string): number {
  const n = typeof tenge === 'string' ? Number(tenge.replace(',', '.').replace(/\s/g, '')) : tenge;
  if (!Number.isFinite(n)) throw new Error(`Не число: ${tenge}`);
  return Math.round(n * 100);
}

function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** What a hidden amount looks like: same for every sum, so nothing about its size leaks. */
export const HIDDEN_AMOUNT = '••••';

/** The summary's amounts are hidden only while the option is on: turning it off shows them again. */
export const amountsHidden = (s: { hideByTap: boolean; hideAmounts: boolean }) => s.hideByTap && s.hideAmounts;

/** 562400 -> "5 624 ₸", 29966 -> "299,66 ₸"; hidden -> "•••• ₸" */
export function formatMoney(tiyn: number, { sign = false, currency = true, hidden = false } = {}): string {
  if (hidden) return currency ? `${HIDDEN_AMOUNT} ₸` : HIDDEN_AMOUNT;
  const abs = Math.abs(tiyn);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  let s = groupThousands(whole);
  if (frac) s += ',' + String(frac).padStart(2, '0');
  if (tiyn < 0) s = '−' + s;
  else if (sign && tiyn > 0) s = '+' + s;
  return currency ? `${s} ₸` : s;
}
