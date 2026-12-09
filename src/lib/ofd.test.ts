import { afterEach, describe, expect, it, vi } from 'vitest';

import small from './__fixtures__/oofd-small.json';
import { formatMoney, toTiyn } from './money';
import { splitItemName } from './itemName';
import type { TFunction } from 'i18next';

import { errorText } from './errors';
import { cleanAddress, fetchReceiptJson, isCertificateFailure, OfdError, parseQrUrl, parseReceipt, shortOrgName } from './ofd';

describe('parseQrUrl', () => {
  it('parses Small receipt QR (http, no slash before ?)', () => {
    const q = parseQrUrl('http://consumer.oofd.kz?i=21501233&f=010101710193&s=5624.00&t=20261030T170842');
    expect(q).toMatchObject({
      host: 'consumer.oofd.kz',
      kkmId: '010101710193',
      fiscalId: '21501233',
      s: '5624.00',
      total: 562400,
      occurredAt: '2026-10-30T17:08:42',
    });
  });

  it('parses Magnum receipt QR (https, trailing slash)', () => {
    const q = parseQrUrl(' https://consumer.oofd.kz/?i=1097876&f=010100805135&s=9423.00&t=20261031T112507\n');
    expect(q.fiscalId).toBe('1097876');
    expect(q.total).toBe(942300);
  });

  it('keeps a receipt link of an OFD it cannot ask: amount and time are in the link', () => {
    expect(parseQrUrl('https://check.someofd.kz/t?i=1&f=2&s=2900.00&t=20261030T170842')).toMatchObject({
      host: 'check.someofd.kz',
      supported: false,
      total: 290000,
      occurredAt: '2026-10-30T17:08:42',
    });
    expect(parseQrUrl('http://consumer.oofd.kz?i=1&f=2&s=3&t=20261030T170842').supported).toBe(true);
  });

  it('rejects non-receipts; an OFD link with no receipt data says which OFD', () => {
    expect(() => parseQrUrl('hello')).toThrow(/notReceipt/);
    expect(() => parseQrUrl('https://example.com/?i=1&f=2')).toThrow(/notReceipt/);
    expect(() => parseQrUrl('https://example.com/?i=1&f=2&s=abc&t=20261030T170842')).toThrow(/notReceipt/);
    expect(() => parseQrUrl('https://new-ofd.kz/receipt/12345')).toThrow(/unsupportedHost: new-ofd.kz/);
    expect(() => parseQrUrl('https://consumer.oofd.kz/?i=1&f=2')).toThrow(/missingData/);
    expect(() => parseQrUrl('https://consumer.oofd.kz/?i=1&f=2')).toThrow(OfdError);
  });
});

describe('parseReceipt', () => {
  const r = parseReceipt(small, { kkmId: '010101710193', fiscalId: '21501233' });

  it('reads header', () => {
    expect(r).toMatchObject({
      kkmId: '010101710193',
      fiscalId: '21501233',
      occurredAt: '2026-10-30T17:08:42',
      storeName: 'ТОО "СКИФ ТРЕЙД"',
      storeBin: '020340002288',
      total: 562400,
      mismatch: false,
    });
  });

  it('treats rounding of items by weight as no mismatch', () => {
    const withOnion = (totalSum: number, onion: number) => {
      const json = structuredClone(small) as typeof small;
      json.ticket.items.push({ ...json.ticket.items[0], commodity: { ...json.ticket.items[0].commodity!, name: 'Лук', sum: onion } });
      json.ticket.totalSum = totalSum;
      return parseReceipt(json, { kkmId: '010101710193', fiscalId: '21501233' }).mismatch;
    };
    expect(withOnion(5624 + 236, 236.42)).toBe(false); // rounded down
    expect(withOnion(5624 + 237, 236.58)).toBe(false); // rounded up
    expect(withOnion(5624 + 230, 236.42)).toBe(true); // a real difference
    expect(withOnion(5624 + 236, 236)).toBe(false);
    expect(withOnion(5624 + 235, 236)).toBe(true); // no tiyn, so any difference counts
  });

  it('reads items', () => {
    expect(r.items).toHaveLength(7);
    expect(r.items[3]).toMatchObject({
      name: 'Батончик snickers 50,5 г',
      brand: 'MARS',
      ntin: '0200092089208',
      quantity: 1,
      unit: 'шт',
      price: 36500,
      sum: 36500,
    });
  });
});

describe('helpers', () => {
  it('splitItemName keeps hyphens inside names', () => {
    expect(splitItemName('A - B-C - D - BRAND')).toEqual({ name: 'D', brand: 'BRAND', kazakh: 'A - B-C' });
    expect(splitItemName('Просто товар')).toEqual({ name: 'Просто товар', brand: null });
    expect(splitItemName('Пияз - Лук - .')).toEqual({ name: 'Лук', brand: null, kazakh: 'Пияз' });
  });

  it('cleanAddress drops repeated parts', () => {
    expect(cleanAddress('г. Алматы, р-н Алмалинский,  г. Алматы, ул. Ауэзова д. 65')).toBe(
      'г. Алматы, р-н Алмалинский, ул. Ауэзова д. 65',
    );
  });

  it('shortOrgName', () => {
    expect(shortOrgName('ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ  Иванов')).toBe('ИП Иванов');
  });

  it('money', () => {
    expect(toTiyn('29.66')).toBe(2966);
    expect(toTiyn(0.1 + 0.2)).toBe(30);
    expect(formatMoney(562400)).toBe('5 624 ₸');
    expect(formatMoney(2966)).toBe('29,66 ₸');
  });
});

describe('fetchReceiptJson', () => {
  const q = parseQrUrl('http://consumer.oofd.kz?i=1&f=2&s=3.00&t=20261030T170842');
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives up when the answer stops halfway: the time limit covers the body too', async () => {
    vi.useFakeTimers();
    // headers arrive, the body never does
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: () => new Promise<string>(() => {}) }));
    const answer = fetchReceiptJson(q, 1000);
    const check = expect(answer).rejects.toMatchObject({ code: 'network', retryable: true, detail: 'timeout' });
    await vi.advanceTimersByTimeAsync(1000);
    await check;
  });

  it('reads a whole answer and keeps network errors retryable', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => '{"ticket":1}' }));
    await expect(fetchReceiptJson(q)).resolves.toEqual({ ticket: 1 });
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    await expect(fetchReceiptJson(q)).rejects.toMatchObject({ code: 'network', retryable: true, detail: 'offline' });
  });

  it('tells an untrusted certificate from no connection, and still asks again (oofd, 2026-11-29)', async () => {
    const android =
      'fetch failed: javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.';
    vi.stubGlobal('fetch', async () => {
      throw new Error(android);
    });
    await expect(fetchReceiptJson(q)).rejects.toMatchObject({ code: 'certificate', retryable: true, detail: android });
    expect(isCertificateFailure('The certificate for this server is invalid.')).toBe(true);
    expect(isCertificateFailure('Network request failed')).toBe(false);
    expect(isCertificateFailure('timeout')).toBe(false);
  });
});

describe('the error shown for a receipt', () => {
  const t = ((key: string, o?: { defaultValue?: string }) => (key.startsWith('ofd.') ? key : o?.defaultValue)) as unknown as TFunction;
  it('a certificate saved as «network» by an older version reads as the certificate', () => {
    expect(errorText(t, 'network|fetch failed: javax.net.ssl.SSLHandshakeException: … Trust anchor for certification path not found.')).toBe('ofd.certificate');
    expect(errorText(t, 'certificate|x')).toBe('ofd.certificate');
    expect(errorText(t, 'network|offline')).toBe('ofd.network');
  });
});

describe('parseReceipt: discounts and markups', () => {
  // the shape oofd gives (SOURCES, the bakery of 2026-11-13), with made-up items and amounts
  const item = (name: string, sum: number, extra: object = {}) => ({
    commodity: { name, quantity: 1, price: sum, sum, measureUnitCode: '796', ntin: '' },
    itemType: 1,
    discount: null,
    markup: null,
    ...extra,
  });
  const receipt = (items: object[], totalSum: number) => ({
    orgTitle: 'ТОО "Пример"',
    orgId: '990140000009',
    ticket: { fiscalId: '1', transactionDate: '2026-11-13T16:24:00', operationType: 2, totalSum, items },
  });
  const q = { kkmId: '1', fiscalId: '1' };

  it('splits a discount of the whole receipt over its items by their sums', () => {
    const promo = { commodity: null, itemType: 5, discount: { discount: true, name: 'Акция дня', sum: 100 }, markup: null };
    const r = parseReceipt(receipt([item('Булка', 600), item('Пирог', 400), promo], 900), q);
    expect(r.mismatch).toBe(false);
    expect(r.items.map((it) => [it.nameRaw, it.sum, it.adjustments])).toEqual([
      ['Булка', 60000, [{ kind: 'discount', name: 'Акция дня', sum: -6000 }]],
      ['Пирог', 40000, [{ kind: 'discount', name: 'Акция дня', sum: -4000 }]],
    ]);
  });

  it('keeps an item its own discount and markup', () => {
    const r = parseReceipt(
      receipt([item('Кофе', 1000, { markup: { name: 'Обслуживание', sum: 100 } }), item('Сок', 500, { discount: { discount: true, name: null, sum: 50 } })], 1550),
      q,
    );
    expect(r.mismatch).toBe(false);
    expect(r.items.map((it) => it.adjustments)).toEqual([[{ kind: 'markup', name: 'Обслуживание', sum: 10000 }], [{ kind: 'discount', name: null, sum: -5000 }]]);
  });

  it('still calls a difference it cannot explain a mismatch', () => {
    expect(parseReceipt(receipt([item('Булка', 600)], 500), q).mismatch).toBe(true);
  });
});
