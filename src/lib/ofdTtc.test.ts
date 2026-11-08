import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import small from './__fixtures__/oofd-small.json';
import { needsPage, OfdError, pageUrl, parseQrUrl } from './ofd';
import { isTtcReceipt, parseStoredReceipt, parseTtcReceipt, TTC_PROVIDER, ttcReceiptBlock } from './ofdTtc';

const page = readFileSync(join(__dirname, '__fixtures__/ttc-synthetic.html'), 'utf8');
const q = { kkmId: '010100000001', fiscalId: '100200300400' };

describe('ofd1.kz QR', () => {
  it('is a supported receipt that needs its page', () => {
    const r = parseQrUrl('https://ofd1.kz/t?i=100200300400&f=010100000001&s=2296.0&t=20261107T091530');
    expect(r).toMatchObject({ host: 'ofd1.kz', fiscalId: '100200300400', kkmId: '010100000001', total: 229600, occurredAt: '2026-11-07T09:15:30' });
    expect(needsPage(r)).toBe(true);
    expect(needsPage(parseQrUrl('http://consumer.oofd.kz?i=1&f=2&s=3.00&t=20261030T170842'))).toBe(false);
  });

  it('opens over https', () => {
    expect(pageUrl({ url: 'http://ofd1.kz/t?i=1' })).toBe('https://ofd1.kz/t?i=1');
  });
});

describe('parseTtcReceipt', () => {
  const r = parseTtcReceipt(page, q);

  it('reads the header', () => {
    expect(r).toMatchObject({
      kkmId: '010100000001',
      fiscalId: '100200300400',
      occurredAt: '2026-11-07T09:15:30',
      storeName: 'ТОО "ТЕСТ МАРКЕТ"',
      storeBin: '123456789012',
      storeAddress: 'Республика Казахстан, г. Алматы, р-н Бостандыкский, ул. Тестовая, д. 1',
      total: 229600,
      // the onion by weight has tiyn, the total is rounded down
      mismatch: false,
    });
  });

  it('reads items: quantity, weight, thousands, a missing NTIN', () => {
    expect(r.items).toHaveLength(3);
    expect(r.items[0]).toMatchObject({ nameRaw: 'Сүт 2,5% 1л - Молоко 2,5% 1л - ТЕСТ', brand: 'ТЕСТ', ntin: '0200000000017', quantity: 2, unit: 'шт', price: 45000, sum: 90000 });
    expect(r.items[1]).toMatchObject({ quantity: 0.535, unit: 'кг', price: 19900, sum: 10647, ntin: null });
    expect(r.items[2]).toMatchObject({ price: 129000, sum: 129000, ntin: '0200000000024' });
  });

  it('refuses a return and a page without the receipt', () => {
    expect(() => parseTtcReceipt(page.replace('Продажа', 'Возврат продажи'), q)).toThrow(/unsupportedOperation/);
    expect(() => parseTtcReceipt('<div>Подтвердите, что вы не робот</div>', q)).toThrow(OfdError);
    expect(isTtcReceipt('<div id="ticket_container"></div>')).toBe(false);
  });
});

describe('stored receipts', () => {
  it('keeps only the receipt block, without the buttons and the form token', () => {
    const block = ttcReceiptBlock(`<p>before</p>${page}`);
    expect(block.startsWith('<span class="ticket_date_time')).toBe(true);
    expect(block).not.toMatch(/csrf|<button/);
    expect(parseTtcReceipt(block, q).items).toHaveLength(3);
  });

  it('reads both kinds back', () => {
    expect(parseStoredReceipt({ provider: TTC_PROVIDER, html: page }, q).total).toBe(229600);
    expect(parseStoredReceipt(small, { kkmId: '010101710193', fiscalId: '21501233' }).total).toBe(562400);
  });
});
