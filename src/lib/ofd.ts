// Fiscal receipt QR -> OFD (fiscal data operator) API -> parsed receipt.
//
// QR on a Kazakh receipt is a link to the OFD consumer page:
//   https://consumer.oofd.kz/?i=<fiscal id>&f=<kkm reg. number>&s=<total>&t=<YYYYMMDDTHHMMSS>
// The page itself is backed by an open JSON endpoint that takes the same parameters.

import { type Adjustment, settleReceipt } from './adjust';
import { cleanItemName } from './itemName';
import { toTiyn } from './money';

export type OfdErrorCode =
  | 'notReceipt'
  | 'unsupportedHost'
  | 'missingData'
  | 'network'
  | 'http'
  | 'notJson'
  | 'badFormat'
  | 'unsupportedOperation'
  /** the OFD has no such receipt yet: the cash register sends it later */
  | 'notYet'
  /** the receipt is on an OFD page that asks the user to pass a check first */
  | 'needsPage'
  /** the phone does not trust the OFD's certificate (it left out its intermediate, 2026-11-29): not «no connection» */
  | 'certificate';

/**
 * The request failed on the OFD's certificate, not on the connection: Android's «Trust anchor for certification path
 * not found» (an intermediate the app does not ship yet, plugins/withOfdCertificates.js), iOS's «certificate … invalid».
 */
export const isCertificateFailure = (message: string) => /SSLHandshake|CertPath|Trust anchor|certificate/i.test(message);

export class OfdError extends Error {
  /**
   * retryable: the receipt may appear later (OFD lag, network), so keep it as pending.
   * Stored in the DB as `code|detail` and translated in the UI.
   */
  constructor(
    readonly code: OfdErrorCode,
    readonly retryable: boolean,
    readonly detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'OfdError';
  }

  get stored() {
    return this.detail ? `${this.code}|${this.detail}` : this.code;
  }
}

export type QrReceipt = {
  url: string;
  host: string;
  /** kkm registration number (РНМ) */
  kkmId: string;
  fiscalId: string;
  /** raw amount string from QR, sent back to OFD untouched */
  s: string;
  t: string;
  total: number;
  occurredAt: string;
  /**
   * An OFD the app can ask. A receipt link of any other OFD is still a receipt: amount and time are in the
   * link, so the purchase is kept and its items wait until that OFD is added (DECISIONS «Чек незнакомого ОФД»).
   */
  supported: boolean;
};

// `api`: an open JSON endpoint, asked in the background. `page`: the receipt is shown only on the
// OFD's own page after a «я не робот» check, so the user opens it in the app and passes the check
// (DECISIONS «ОФД Транстелеком: чек через страницу с проверкой»).
type Provider = { kind: 'api'; apiUrl: (q: QrReceipt) => string } | { kind: 'page' };

const PROVIDERS: Record<string, Provider> = {
  'consumer.oofd.kz': {
    kind: 'api',
    apiUrl: (q) =>
      'https://consumer.oofd.kz/api/consumer-proxy/api/tickets/get-by-url' +
      `?f=${encodeURIComponent(q.kkmId)}&i=${encodeURIComponent(q.fiscalId)}` +
      `&s=${encodeURIComponent(q.s)}&t=${encodeURIComponent(q.t)}`,
  },
  // kOFD, АО «QMobile» (ex Jusan Mobile): the QR page is an app on cabinet.kofd.kz over this endpoint, answer parsed in ofdKofd.ts
  'consumer.kofd.kz': {
    kind: 'api',
    apiUrl: (q) =>
      'https://cabinet.kofd.kz/api/tickets' +
      `?registrationNumber=${encodeURIComponent(q.kkmId)}&ticketNumber=${encodeURIComponent(q.fiscalId)}` +
      `&ticketDate=${q.occurredAt.slice(0, 10)}`,
  },
  // WOFD, ТОО «Smartcontract»: the same endpoint as kOFD's, answer parsed in ofdWofd.ts
  'consumer.wofd.kz': {
    kind: 'api',
    apiUrl: (q) =>
      'https://cabinet.wofd.kz/api/tickets' +
      `?registrationNumber=${encodeURIComponent(q.kkmId)}&ticketNumber=${encodeURIComponent(q.fiscalId)}` +
      `&ticketDate=${q.occurredAt.slice(0, 10)}`,
  },
  // АО «Транстелеком»
  'ofd1.kz': { kind: 'page' },
};

const providerHost = (host: string) => host.replace(/^www\./, '');

export const isSupportedHost = (host: string) => providerHost(host) in PROVIDERS;

/** The receipt comes only from the OFD's page, opened by the user (see PROVIDERS). */
export const needsPage = (q: Pick<QrReceipt, 'host'>) => PROVIDERS[providerHost(q.host)]?.kind === 'page';

/** The QR link as an https address: the page is opened in the app, and Android refuses plain http there. */
export const pageUrl = (q: Pick<QrReceipt, 'url'>) => q.url.replace(/^http:/i, 'https:');

// React Native's URL implementation is incomplete, so parse by hand.
export function parseQrUrl(raw: string): QrReceipt {
  const url = raw.trim();
  const host = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1].toLowerCase();
  if (!host) throw new OfdError('notReceipt', false);
  const supported = isSupportedHost(host);
  // a link with no receipt data: one of ours is broken, another OFD's is in a shape we do not read
  const noData = () =>
    supported
      ? new OfdError('missingData', false)
      : /ofd/.test(host)
        ? new OfdError('unsupportedHost', false, host)
        : new OfdError('notReceipt', false);

  const query = /^[^?#]*\?([^#]*)/.exec(url)?.[1];
  if (!query) throw noData();
  const q: Record<string, string> = {};
  for (const part of query.split('&')) {
    const [k, v = ''] = part.split('=');
    try {
      if (k) q[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      throw noData();
    }
  }
  const { f, i, s, t } = q;
  const dt = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(t ?? '');
  if (!f || !i || !s || !dt || !/^\d+(?:[.,]\d+)?$/.test(s)) throw noData();

  return {
    url,
    host,
    kkmId: f,
    fiscalId: i,
    s,
    t,
    total: toTiyn(s),
    occurredAt: `${dt[1]}-${dt[2]}-${dt[3]}T${dt[4]}:${dt[5]}:${dt[6]}`,
    supported,
  };
}

/**
 * Asks the OFD for a receipt. The time limit covers the whole answer, body included: a connection
 * dropped mid-answer once could leave the receipt «Проверяем…» until the app was restarted. The
 * race does not rely on the fetch implementation honouring the abort while reading the body.
 */
export async function fetchReceiptJson(q: QrReceipt, timeoutMs = 15000): Promise<unknown> {
  const provider = PROVIDERS[providerHost(q.host)];
  if (!provider) throw new OfdError('unsupportedHost', false, q.host);
  if (provider.kind !== 'api') throw new OfdError('needsPage', false);
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new OfdError('network', true, 'timeout'));
    }, timeoutMs);
  });
  let res: Response;
  let body: string;
  try {
    res = await Promise.race([fetch(provider.apiUrl(q), { headers: { Accept: 'application/json' }, signal: ctrl.signal }), timeout]);
    body = await Promise.race([res.text(), timeout]);
  } catch (e) {
    if (e instanceof OfdError) throw e;
    const message = e instanceof Error ? e.message : String(e);
    // still asked again: the receipt comes once a version ships the OFD's new intermediate (requeueCertificateFailed)
    throw new OfdError(isCertificateFailure(message) ? 'certificate' : 'network', true, message);
  } finally {
    clearTimeout(timer);
  }
  // OFD answers 500 {"code":"INTERNAL_ERROR"} both for "not uploaded yet" and for real failures
  if (!res.ok) throw new OfdError('http', true, String(res.status));
  try {
    return JSON.parse(body);
  } catch {
    throw new OfdError('notJson', true);
  }
}

export type ParsedItem = {
  name: string;
  nameRaw: string;
  brand: string | null;
  ntin: string | null;
  quantity: number;
  unit: string | null;
  price: number;
  /** the shelf sum of the line, before the receipt's discounts and markups */
  sum: number;
  /** this item's share of them (lib/adjust.ts): paid = sum + their sum */
  adjustments?: Adjustment[];
};

export type ParsedReceipt = {
  kkmId: string;
  fiscalId: string;
  occurredAt: string;
  /** null when the receipt has no title: screens show «Чек» in the reader's language, nothing is stored in one */
  storeName: string | null;
  storeBin: string | null;
  storeAddress: string | null;
  total: number;
  items: ParsedItem[];
  /** the items differ from the total by more than rounding and the receipt did not say why (an unnamed line) */
  mismatch: boolean;
  /** the receipt says it was paid in cash only (wave 11: it goes to the cash account); absent = card or not said */
  paidInCash?: boolean;
};

const LEGAL_FORMS: [RegExp, string][] = [
  [/ТОВАРИЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ/i, 'ТОО'],
  [/ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ/i, 'ИП'],
  [/АКЦИОНЕРНОЕ ОБЩЕСТВО/i, 'АО'],
];

/** OFD addresses repeat parts: "г. Алматы, р-н Алмалинский,  г. Алматы, ул. Ауэзова д. 65" */
export function cleanAddress(address: string): string {
  const seen = new Set<string>();
  return address
    .split(',')
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()))
    .join(', ');
}

export function shortOrgName(title: string): string {
  let s = title.trim();
  for (const [re, short] of LEGAL_FORMS) s = s.replace(re, short);
  return s.replace(/\s+/g, ' ');
}

// Field names follow the consumer.oofd.kz response; see __fixtures__/oofd-small.json.
/** A discount or markup in an oofd answer: `{ discount: true, name: 'Песочная пятница', sum: 65 }`, sum in tenge. */
type OofdModifier = { name?: string | null; sum?: number | null };

type OofdResponse = {
  orgTitle?: string;
  orgId?: string;
  retailPlaceAddress?: string;
  kkmFnsId?: string;
  measureUnits?: Record<string, string>;
  ticket?: {
    fiscalId?: string;
    transactionDate?: string;
    operationType?: number;
    totalSum?: number;
    /** how it was paid: CARD (also Kaspi QR) or CASH, with the sum of each */
    payments?: { paymentType?: string; sum?: number }[] | null;
    items?: {
      itemType?: number;
      /** a discount or markup: of the whole receipt in an entry without a commodity, else of that item */
      discount?: OofdModifier | null;
      markup?: OofdModifier | null;
      commodity?: {
        name?: string;
        ntin?: string | null;
        quantity?: number;
        price?: number;
        sum?: number;
        measureUnitCode?: string;
      };
    }[];
  };
};

const OPERATION_SELL = 2;

export function parseReceipt(json: unknown, q: Pick<QrReceipt, 'kkmId' | 'fiscalId'>): ParsedReceipt {
  const d = json as OofdResponse;
  const t = d?.ticket;
  if (!t || !Array.isArray(t.items)) throw new OfdError('badFormat', false);
  if (t.operationType !== undefined && t.operationType !== OPERATION_SELL) {
    throw new OfdError('unsupportedOperation', false, String(t.operationType));
  }

  // an entry with a commodity is an item, with its own discount or markup; one without (itemType 5) is the
  // whole receipt's (SOURCES, the bakery of 2026-11-13)
  const items: ParsedItem[] = [];
  const receiptWide: Adjustment[] = [];
  for (const it of t.items) {
    const c = it.commodity;
    const own = modifiers(it);
    if (!c) {
      receiptWide.push(...own);
      continue;
    }
    if (!c.name) continue;
    const { name, brand } = cleanItemName(c.name);
    items.push({
      name,
      nameRaw: c.name,
      brand,
      ntin: c.ntin || null,
      quantity: c.quantity ?? 1,
      unit: d.measureUnits?.[c.measureUnitCode ?? '']?.trim() || null,
      price: toTiyn(c.price ?? 0),
      sum: toTiyn(c.sum ?? 0),
      ...(own.length && { adjustments: own }),
    });
  }

  const total = toTiyn(t.totalSum ?? 0);
  return {
    kkmId: d.kkmFnsId || q.kkmId,
    fiscalId: t.fiscalId || q.fiscalId,
    occurredAt: (t.transactionDate ?? '').slice(0, 19),
    storeName: d.orgTitle ? shortOrgName(d.orgTitle) : null,
    storeBin: d.orgId || null,
    storeAddress: d.retailPlaceAddress ? cleanAddress(d.retailPlaceAddress) || null : null,
    total,
    ...settleReceipt(items, receiptWide, total),
    ...(paidInCashOnly(t.payments) && { paidInCash: true }),
  };
}

/** Every payment that carries money is in cash (a part by card, and it is the card's: the main account). */
function paidInCashOnly(payments: { paymentType?: string; sum?: number }[] | null | undefined): boolean {
  const paid = (payments ?? []).filter((p) => (p.sum ?? 0) > 0);
  return paid.length > 0 && paid.every((p) => p.paymentType === 'CASH');
}

/** The discount and markup of an oofd entry, as adjustments (a discount is negative). */
function modifiers(it: { discount?: OofdModifier | null; markup?: OofdModifier | null }): Adjustment[] {
  const out: Adjustment[] = [];
  const name = (m: OofdModifier) => m.name?.trim() || null;
  if (it.discount?.sum) out.push({ kind: 'discount', name: name(it.discount), sum: -Math.abs(toTiyn(it.discount.sum)) });
  if (it.markup?.sum) out.push({ kind: 'markup', name: name(it.markup), sum: Math.abs(toTiyn(it.markup.sum)) });
  return out;
}
