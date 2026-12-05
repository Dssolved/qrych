// Receipts of kOFD, АО «QMobile» (ex Jusan Mobile; consumer.kofd.kz). The QR page is an app on cabinet.kofd.kz backed by an
// open JSON endpoint (no check to pass): GET /api/tickets?registrationNumber=<f>&ticketNumber=<i>&ticketDate=<yyyy-MM-dd>.
// The answer is the receipt as printed, line by line (2026-11-09, Burger King / ТОО "QSR"):
//   {"data":{"found":1,"ticket":[{"text":"                   ТОО \"QSR\"     ","style":0},
//     "БСН/БИН 110640022629", "Продажа", "ФИСКАЛДЫҚ БЕЛГІ/ФИСКАЛЬНЫЙ ПРИЗНАК: 1448226248950",
//     "УАҚЫТЫ/ВРЕМЯ: 09.11.2026 11:43:47", "КТН/РНМ 600704420966", "*****…",
//     "Номад Воппер", "1 (Штука) x 2 900,00₸                = 2 900,00₸", "НДС  400,00₸", "-----…",
//     … "БАРЛЫҒЫ/ИТОГО: 2 900,00₸" (style 1), advertising lines]}, "error": null}
// Thousands are split with a no-break space, decimals with a comma.
// WOFD (Smartcontract, consumer.wofd.kz) prints the same way: parsePrintedTicket reads both (ofdWofd.ts).

import { cleanItemName } from './itemName';
import { toTiyn } from './money';
import { type Adjustment, settleReceipt } from './adjust';
import { cleanAddress, OfdError, shortOrgName, type ParsedItem, type ParsedReceipt, type QrReceipt } from './ofd';

type KofdResponse = { data?: { found?: number; ticket?: { text?: string }[] | null } | null; error?: unknown };

/** The answer of the kofd endpoint (saved as is in `transactions.raw_json`). */
export const isKofdResponse = (json: unknown): json is KofdResponse =>
  !!json && typeof json === 'object' && 'data' in json && 'error' in json;

const MONEY = String.raw`(\d[\d\s]*(?:,\d+)?)\s*₸`;
// "1 (Штука) x 2 900,00₸   = 2 900,00₸", "0,535 (Килограмм) x 1 290,00₸ = 690,15₸"
const ITEM_LINE = new RegExp(String.raw`^(\d[\d\s]*(?:,\d+)?)\s*(?:\(([^)]*)\))?\s*[xх×*]\s*${MONEY}\s*=\s*${MONEY}$`);

const UNITS: Record<string, string> = { штука: 'шт', килограмм: 'кг', литр: 'л', метр: 'м', грамм: 'г', упаковка: 'уп' };

/** The last amount of a line: «Клаб сэндвич … 339,00₸». */
const LAST_MONEY = new RegExp(String.raw`${MONEY}\s*$`);

/** A line that opens an item's markup or discount (Kazakh/Russian, as printed); null for any other line. */
export function adjustmentHeader(line: string): Adjustment['kind'] | null {
  if (line.includes('=') || line.includes('₸') || /сумма/i.test(line)) return null;
  if (/НАЦЕНКА|ҮСТЕМЕ/i.test(line)) return 'markup';
  if (/СКИДКА|ЖЕҢІЛДІК/i.test(line)) return 'discount';
  return null;
}

const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

export function parseKofdReceipt(json: unknown, q: Pick<QrReceipt, 'kkmId' | 'fiscalId'>): ParsedReceipt {
  if (!isKofdResponse(json)) throw new OfdError('badFormat', false);
  return parsePrintedTicket(json.data, q);
}

/** The ticket printed line by line, as kOFD and WOFD give it: { found, ticket: [{ text, style }] }. */
export function parsePrintedTicket(
  data: { found?: number; ticket?: { text?: string }[] | null } | null | undefined,
  q: Pick<QrReceipt, 'kkmId' | 'fiscalId'>,
): ParsedReceipt {
  // nothing found: the cash register has not sent the receipt to the OFD yet
  if (!data?.found || !Array.isArray(data.ticket)) throw new OfdError('notYet', true);
  const lines = data.ticket.map((l) => (l?.text ?? '').replace(/\s+/g, ' ').trim());

  const binAt = lines.findIndex((l) => /БИН\s*\d{12}/.test(l));
  const opAt = lines.findIndex((l) => /^(Продажа|Сату|Возврат|Қайтару)/i.test(l));
  if (opAt >= 0 && /Возврат|Қайтару/i.test(lines[opAt])) throw new OfdError('unsupportedOperation', false, 'return');

  const title = lines.slice(0, binAt >= 0 ? binAt : 1).filter(Boolean).join(' ');
  const head = binAt >= 0 && opAt > binAt ? lines.slice(binAt + 1, opAt).filter(Boolean).join(', ') : '';
  // WOFD prints the address at the end, in Kazakh and then in Russian («г.Алматы, …, д.» + «63/92»)
  const cityAt = head ? -1 : lines.findIndex((l) => /^г\.\s?[А-ЯЁ]/.test(l));
  // the address goes on until an empty line, a «ФДО: …» line or a separator
  const cityEnd = cityAt < 0 ? -1 : lines.findIndex((l, i) => i > cityAt && (!l || l.includes(':') || /^-{5,}/.test(l)));
  const tail = cityAt >= 0 ? lines.slice(cityAt, cityEnd < 0 ? undefined : cityEnd).join(' ') : '';
  const address = head || tail;
  const find = (re: RegExp) => lines.map((l) => re.exec(l)).find(Boolean) ?? null;
  const bin = find(/БИН\s*(\d{12})/)?.[1] ?? null;
  const fiscalId = find(/ФИСКАЛЬНЫЙ ПРИЗНАК:\s*(\d+)/)?.[1];
  const kkmId = find(/РНМ\s*(\d+)/)?.[1];
  const date = find(/ВРЕМЯ:\s*(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}:\d{2}:\d{2})/);
  const totalLine = find(new RegExp(`ИТОГО:\\s*${MONEY}`));

  // items: between the "****" line and the first "----" line; a name (maybe on several lines), then its amount line,
  // then extra lines of the item (НДС, discounts) that carry a sum
  const start = lines.findIndex((l) => /^\*{5,}/.test(l));
  const end = lines.findIndex((l, i) => i > start && /^-{5,}/.test(l));
  const items: ParsedItem[] = [];
  let name: string[] = [];
  // «ҮСТЕМЕ БАҒА/НАЦЕНКА» or «ЖЕҢІЛДІК/СКИДКА» under an item: its amount is on the next line with ₸
  let pending: Adjustment['kind'] | null = null;
  for (const l of lines.slice(start + 1, end >= 0 ? end : undefined)) {
    const m = ITEM_LINE.exec(l);
    const header = m ? null : adjustmentHeader(l);
    if (header) {
      pending = header;
      continue;
    }
    if (pending && !m && l.includes('₸')) {
      const amount = LAST_MONEY.exec(l);
      const item = items.at(-1);
      if (amount && item) {
        const sum = toTiyn(amount[1]);
        item.adjustments = [...(item.adjustments ?? []), { kind: pending, name: null, sum: pending === 'discount' ? -sum : sum }];
      }
      pending = null;
      continue;
    }
    if (m) {
      pending = null;
      const nameRaw = name.join(' ');
      name = [];
      if (!nameRaw) continue;
      // «(Штука)», or Kazakh and Russian «(Дана/Штука)»
      const unit = m[2]?.split('/').pop()?.trim();
      const { name: clean, brand } = cleanItemName(nameRaw);
      items.push({
        name: clean,
        nameRaw,
        brand,
        ntin: null,
        quantity: num(m[1]),
        unit: unit ? (UNITS[unit.toLowerCase()] ?? unit) : null,
        price: toTiyn(m[3]),
        sum: toTiyn(m[4]),
      });
    } else if (l && !l.includes('₸')) {
      name.push(l);
    }
  }

  if (start < 0 || !totalLine || !items.length) throw new OfdError('badFormat', false);
  const total = toTiyn(totalLine[1]);
  // «Банковская карта: 2 800,00₸» is what they print for a card; cash is believed only as «Наличные: …» with money
  // and nothing by card (no cash receipt seen yet — SOURCES)
  const paid = (re: RegExp) => toTiyn(find(new RegExp(String.raw`${re.source}\s*${MONEY}`, 'i'))?.[1] ?? '0');
  const paidInCash = paid(/Наличные:/) > 0 && paid(/карта:/) === 0;

  return {
    kkmId: kkmId || q.kkmId,
    fiscalId: fiscalId || q.fiscalId,
    occurredAt: date ? `${date[3]}-${date[2]}-${date[1]}T${date[4]}` : '',
    storeName: title ? shortOrgName(title) : null,
    storeBin: bin,
    storeAddress: address ? cleanAddress(address) || null : null,
    total,
    ...settleReceipt(items, [], total),
    ...(paidInCash && { paidInCash: true }),
  };
}
