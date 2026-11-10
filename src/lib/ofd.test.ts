import { afterEach, describe, expect, it, vi } from 'vitest';

import small from './__fixtures__/oofd-small.json';
import { formatMoney, toTiyn } from './money';
import { splitItemName } from './itemName';
import { cleanAddress, fetchReceiptJson, OfdError, parseQrUrl, parseReceipt, shortOrgName } from './ofd';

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
});
