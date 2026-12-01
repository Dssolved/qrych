// What a Kaspi notification says, read by templates written from the collected samples (SOURCES.md →
// «Уведомления Kaspi»). Pure, tested on made-up texts in the same shapes. A text no template reads is
// `unknown` when it names an amount (the Inbox shows it as is) and `ignored` otherwise.

/** Money in tiyn. */
type Money = number;

export type KaspiPush =
  /** «Покупка: 1 890 ₸ / YANDEX.GO / Доступно: 3 110 ₸»; in another currency the tenge are in brackets */
  | { kind: 'purchase'; amount: Money; merchant: string; foreign: string | null; balance: Money | null }
  /** «Отмена покупки: …» — the same lines as a purchase */
  | { kind: 'cancel'; amount: Money; merchant: string; foreign: string | null; balance: Money | null }
  /** «Пополнение: 1 890 ₸ / Андрей П.» — from a person (no balance line) */
  | { kind: 'transfer'; amount: Money; from: string; balance: Money | null }
  /** «Пополнение: 350 000 ₸ / С другого банка / Доступно: …» */
  | { kind: 'bank'; amount: Money; balance: Money | null }
  /**
   * «Kaspi Депозит D-003» · «Проценты за октябрь: / 12 129,41 ₸ / На Депозите: 1 009 581,99 ₸» — the amount
   * on its own line; always income, the one kind written without asking (DECISIONS, 2026-11-16)
   */
  | { kind: 'interest'; amount: Money; account: string | null; balance: Money | null }
  /** «Билет Onay. Оплата проезда» — no amount: the fare is put in, to be changed if it differs */
  | { kind: 'transit'; amount: Money }
  /** a money line no template knows: shown as is */
  | { kind: 'unknown'; amount: Money; text: string }
  /** ads, delivery statuses, one-time codes */
  | { kind: 'ignored' };

/** A single Onay ride in Almaty (2026-11): the fare a transit push is put in at. */
export const ONAY_FARE = 12000;

const AMOUNT = /(\d[\d\s  ]*(?:[.,]\d{1,2})?)\s*₸/;

/** «1 890 ₸» → 189000 tiyn; spaces of any kind group the thousands. */
export function readTenge(text: string): Money | null {
  const m = AMOUNT.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/[\s  ]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** «Покупка: 1 $ (454 ₸)» → the tenge in brackets, and «1 $» as it was paid. */
function readAmount(line: string): { amount: Money; foreign: string | null } | null {
  const bracket = /:\s*(.+?)\s*\(([^)]*₸)\)/.exec(line);
  if (bracket) {
    const amount = readTenge(bracket[2]);
    return amount == null ? null : { amount, foreign: bracket[1].trim() };
  }
  const amount = readTenge(line);
  return amount == null ? null : { amount, foreign: null };
}

const balanceOf = (lines: string[]) => {
  const line = lines.find((l) => /^Доступно:/i.test(l));
  return line ? readTenge(line) : null;
};

export function parseKaspiPush(title: string | null | undefined, text: string | null | undefined): KaspiPush {
  const body = (text ?? '').trim();
  const lines = body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const first = lines[0] ?? '';

  if (/Код:\s*\d/.test(body)) return { kind: 'ignored' };
  if (/Onay/i.test(body) && /проезд/i.test(body)) return { kind: 'transit', amount: ONAY_FARE };

  const purchase = /^(Отмена покупки|Покупка):/i.exec(first);
  if (purchase) {
    const read = readAmount(first);
    const merchant = lines[1] && !/^Доступно:/i.test(lines[1]) ? lines[1] : '';
    if (read) {
      const kind = /^Отмена/i.test(purchase[1]) ? 'cancel' : 'purchase';
      return { kind, amount: read.amount, merchant, foreign: read.foreign, balance: balanceOf(lines) };
    }
  }

  // the deposit is named in the title («Kaspi Депозит D-003») or on a line above the interest (title
  // «Депозиты», 2026-12-01); no \b: in JS it knows only Latin letters, so «Проценты\b» never matches
  const at = lines.findIndex((l) => /^Проценты(\s|:|$)/i.test(l));
  const named = [title ?? '', ...lines.slice(0, Math.max(at, 0))].join('\n');
  if (at >= 0 && /депозит/i.test(named)) {
    // the amount is on the «Проценты» line or the next one; the balance line comes after it
    const amount = readTenge(lines.slice(at, at + 2).join(' '));
    const balanceLine = lines.find((l) => /^На Депозите:/i.test(l));
    if (amount != null) {
      return { kind: 'interest', amount, account: /\bD-\d+/i.exec(named)?.[0] ?? null, balance: balanceLine ? readTenge(balanceLine) : null };
    }
  }

  if (/^Пополнение:/i.test(first)) {
    const amount = readTenge(first);
    const second = lines[1] ?? '';
    if (amount != null && /другого банка/i.test(second)) return { kind: 'bank', amount, balance: balanceOf(lines) };
    if (amount != null && second && !/^Доступно:/i.test(second)) return { kind: 'transfer', amount, from: second, balance: balanceOf(lines) };
  }

  // a money push of «Kaspi Gold» or «Kaspi Депозит» in a shape not seen yet; ads carry «₸» too, so only these titles
  const amount = readTenge(first);
  if (amount != null && /^Kaspi\b/i.test(title ?? '') && !/Бонус/i.test(body)) return { kind: 'unknown', amount, text: body };
  return { kind: 'ignored' };
}
