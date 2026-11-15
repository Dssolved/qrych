// Receipts of АО «Транстелеком» (ofd1.kz). The QR leads to a page that shows the receipt only after a
// «я не робот» check; the user passes it in the app (src/app/receipt-page/[id].tsx) and the page's
// receipt block comes here as HTML. See DECISIONS «ОФД Транстелеком: чек через страницу с проверкой».
//
// The block, as the page gives it (2026-11-08):
//   <span class="ticket_date_time d-none">2026-11-08 17:48:06.000000</span>
//   <span class="ticket_fiscal_mark d-none">…</span> <span class="ticket_state_number d-none">…</span>
//   <div class="ticket_header"> org title, «ИИН/БИН : <span>…</span>», address in span.wb-all,
//     «Кассовый чек <span>/ … / Продажа</span>» </div>
//   <ol class="ready_ticket__items_list"> <li> <span class="wb-all">name</span>
//     <div class="ready_ticket__item"><b>code</b> 895.00 x 1 шт = 895.00 … NTIN: 0200006406077</div> </li> … </ol>
//   <span class="ticket_total">8128.00</span>

import { cleanItemName } from './itemName';
import { toTiyn } from './money';
import { isKofdResponse, parseKofdReceipt } from './ofdKofd';
import { isWofdResponse, parseWofdReceipt } from './ofdWofd';
import { settleReceipt } from './adjust';
import { cleanAddress, OfdError, parseReceipt, shortOrgName, type ParsedItem, type ParsedReceipt } from './ofd';

export const TTC_PROVIDER = 'ofd1.kz';

/** What is kept of the page in `transactions.raw_json`: the receipt block only. */
export type TtcStored = { provider: typeof TTC_PROVIDER; html: string };

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ' };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Text of an HTML piece: tags dropped, entities decoded, whitespace collapsed. */
const text = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const spanByClass = (html: string, cls: string) =>
  new RegExp(`<span[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</span>`).exec(html)?.[1];

/** "2 290.00", "0,535" -> number */
const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

/**
 * The receipt block cut out of what the page shows: from the first receipt field up to the buttons
 * under it (copy link, print, email with a form token), which are not the receipt.
 */
export function ttcReceiptBlock(html: string): string {
  const start = html.search(/<span[^>]*class="ticket_date_time/);
  const from = start >= 0 ? html.slice(start) : html;
  const end = from.search(/<button\b/);
  return (end >= 0 ? from.slice(0, end) : from).trim();
}

/** The page's receipt block has come: it has the items list and the total. */
export const isTtcReceipt = (html: string) => /ready_ticket__items_list/.test(html) && /ticket_total/.test(html);

export function parseTtcReceipt(html: string, q: { kkmId: string; fiscalId: string }): ParsedReceipt {
  if (!isTtcReceipt(html)) throw new OfdError('badFormat', false);

  const header = /class="ticket_header"[^>]*>([\s\S]*?)<div class="ticket_body"/.exec(html)?.[1] ?? '';
  const headerText = text(header);
  // a return or a cancelled sale is not a purchase
  if (/Возврат|Қайтару/i.test(headerText)) throw new OfdError('unsupportedOperation', false, 'return');

  const title = /<span[^>]*>([\s\S]*?)<\/span>/.exec(header)?.[1];
  const bin = /БИН\s*:\s*<span[^>]*>\s*(\d{12})/.exec(header)?.[1] ?? null;
  const address = spanByClass(header, 'wb-all');

  const date = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(spanByClass(html, 'ticket_date_time') ?? '');

  const list = /class="ready_ticket__items_list"[^>]*>([\s\S]*?)<\/ol>/.exec(html)?.[1] ?? '';
  const items: ParsedItem[] = list
    .split(/<li\b/)
    .slice(1)
    .flatMap((li): ParsedItem[] => {
      const rawName = spanByClass(li, 'wb-all');
      const body = /class="ready_ticket__item"[^>]*>([\s\S]*)/.exec(li)?.[1];
      if (!rawName || !body) return [];
      // "<b>298070</b> 895.00 x 1 шт = 895.00": the code in bold, then price x quantity unit = sum
      const line = /<\/b>([\s\S]*?)<div/.exec(body)?.[1] ?? body;
      const m = /([\d\s.,]+?)\s*[xх×*]\s*([\d\s.,]+?)\s*([^\d\s=.,][^=]*?)?\s*=\s*([\d\s.,]+\d)/.exec(text(line));
      if (!m) return [];
      const nameRaw = text(rawName);
      const { name, brand } = cleanItemName(nameRaw);
      return [
        {
          name,
          nameRaw,
          brand,
          ntin: /NTIN:\s*(\d+)/.exec(body)?.[1] ?? null,
          quantity: num(m[2]),
          unit: m[3]?.trim() || null,
          price: toTiyn(m[1]),
          sum: toTiyn(m[4]),
        },
      ];
    });

  const totalText = text(spanByClass(html, 'ticket_total') ?? '');
  if (!totalText || !items.length) throw new OfdError('badFormat', false);
  const total = toTiyn(totalText);

  return {
    kkmId: text(spanByClass(html, 'ticket_state_number') ?? '') || q.kkmId,
    fiscalId: text(spanByClass(html, 'ticket_fiscal_mark') ?? '') || q.fiscalId,
    occurredAt: date ? `${date[1]}T${date[2]}` : '',
    storeName: title ? shortOrgName(text(title)) : null,
    storeBin: bin,
    storeAddress: address ? cleanAddress(text(address)) || null : null,
    total,
    // ofd1.kz discounts are not known yet (no such receipt seen): a difference is an unnamed line
    ...settleReceipt(items, [], total),
  };
}

/** A receipt saved in `raw_json` read again, whichever OFD it came from. */
export function parseStoredReceipt(raw: unknown, q: { kkmId: string; fiscalId: string }): ParsedReceipt {
  const stored = raw as Partial<TtcStored> | null;
  if (stored?.provider === TTC_PROVIDER && typeof stored.html === 'string') return parseTtcReceipt(stored.html, q);
  if (isKofdResponse(raw)) return parseKofdReceipt(raw, q);
  if (isWofdResponse(raw)) return parseWofdReceipt(raw, q);
  return parseReceipt(raw, q);
}
