// Receipts of WOFD, ТОО «Smartcontract» (consumer.wofd.kz). The QR page is an app on cabinet.wofd.kz backed by an
// open JSON endpoint, the same as kOFD's (no check to pass): GET /api/tickets?registrationNumber=<f>&ticketNumber=<i>
// &ticketDate=<yyyy-MM-dd>. Found 2026-11-11 by a receipt of 10 November (Centras Brands, 5 300 ₸).
// The answer is the receipt as printed, line by line, like kOFD's but without the { data, error } wrapper:
//   {"found":1,"ticket":[{"text":"ТОО \"…\"","style":0}, "БСН/БИН …", "Сату/Продажа", "…ФИСКАЛЬНЫЙ ПРИЗНАК: …",
//     "УАҚЫТЫ/ВРЕМЯ: 10.11.2026 18:26:03", "КТН/РНМ …", "*****…", "<item>", "1 (Дана/Штука) x 2 000,00₸ = 2 000,00₸",
//     "ҚҚС/НДС 275,86₸", "-----…", …, "БАРЛЫҒЫ/ИТОГО: 5 300,00₸" (style 1), the address in Kazakh and Russian at the end],
//    "ticketUrl":"https://consumer.wofd.kz/?i=…"}
// Not found yet: {"found":0,"ticket":null,"ticketUrl":null}.
import { OfdError, type ParsedReceipt, type QrReceipt } from './ofd';
import { parsePrintedTicket } from './ofdKofd';

type WofdResponse = { found?: number; ticket?: { text?: string }[] | null; ticketUrl?: string | null };

/** The answer of the wofd endpoint (saved as is in `transactions.raw_json`). */
export const isWofdResponse = (json: unknown): json is WofdResponse =>
  !!json && typeof json === 'object' && 'found' in json && 'ticketUrl' in json && !('data' in json);

export function parseWofdReceipt(json: unknown, q: Pick<QrReceipt, 'kkmId' | 'fiscalId'>): ParsedReceipt {
  if (!isWofdResponse(json)) throw new OfdError('badFormat', false);
  return parsePrintedTicket(json, q);
}
