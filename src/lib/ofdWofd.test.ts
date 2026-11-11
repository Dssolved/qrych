import { describe, expect, it } from 'vitest';

import kofd from './__fixtures__/kofd-synthetic.json';
import receipt from './__fixtures__/wofd-synthetic.json';
import { parseQrUrl } from './ofd';
import { isWofdResponse, parseWofdReceipt } from './ofdWofd';
import { parseStoredReceipt } from './ofdTtc';

const q = { kkmId: '600700000002', fiscalId: '200300400500' };

describe('consumer.wofd.kz QR', () => {
  it('is a supported host with an open API', () => {
    const r = parseQrUrl('https://consumer.wofd.kz/?i=200300400500&f=600700000002&s=2800.00&t=20261108T190510');
    expect(r).toMatchObject({ host: 'consumer.wofd.kz', ...q, total: 280000, occurredAt: '2026-11-08T19:05:10', supported: true });
  });
});

describe('parseWofdReceipt', () => {
  const r = parseWofdReceipt(receipt, q);

  it('reads the header and the address printed at the end', () => {
    expect(r).toMatchObject({
      ...q,
      occurredAt: '2026-11-08T19:05:10',
      storeName: 'ТОО "Пример Фуд"',
      storeBin: '990240000002',
      total: 280000,
      mismatch: false,
    });
    expect(r.storeAddress).toMatch(/^г\.\s?Алматы, Бостандыкский район, пр\. Абая.*1$/);
  });

  it('reads items with the Kazakh and Russian unit, skipping VAT lines', () => {
    expect(r.items).toMatchObject([
      { nameRaw: 'Сэндвич куриный', quantity: 2, unit: 'шт', price: 125000, sum: 250000 },
      { nameRaw: 'Вода негазированная 500 мл', quantity: 1, unit: 'шт', price: 30000, sum: 30000 },
    ]);
  });

  it('a receipt the OFD does not have yet is asked again later', () => {
    expect(() => parseWofdReceipt({ found: 0, ticket: null, ticketUrl: null }, q)).toThrow(/notYet/);
  });

  it('a saved answer is read back as WOFD, and kOFD answers are not taken for it', () => {
    expect(parseStoredReceipt(receipt, q).total).toBe(280000);
    expect(isWofdResponse(kofd)).toBe(false);
  });
});
