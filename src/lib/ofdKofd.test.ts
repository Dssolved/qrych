import { describe, expect, it } from 'vitest';

import receipt from './__fixtures__/kofd-synthetic.json';
import { OfdError, parseQrUrl } from './ofd';
import { parseKofdReceipt } from './ofdKofd';
import { parseStoredReceipt } from './ofdTtc';

const q = { kkmId: '600700000001', fiscalId: '100200300400' };

describe('consumer.kofd.kz QR', () => {
  it('is a supported host with an open API', () => {
    const r = parseQrUrl('http://consumer.kofd.kz?i=100200300400&f=600700000001&s=3590.00&t=20261107T091530');
    expect(r).toMatchObject({ host: 'consumer.kofd.kz', ...q, total: 359000, occurredAt: '2026-11-07T09:15:30' });
  });
});

describe('parseKofdReceipt', () => {
  const r = parseKofdReceipt(receipt, q);

  it('reads the header', () => {
    expect(r).toMatchObject({
      ...q,
      occurredAt: '2026-11-07T09:15:30',
      storeName: 'ТОО "Пример"',
      storeBin: '990140000001',
      storeAddress: 'г. Алматы, ул. Абая 1',
      total: 359000,
      mismatch: false,
    });
  });

  it('reads items: quantity, unit, thousands with a no-break space, names on two lines', () => {
    expect(r.items).toEqual([
      expect.objectContaining({ nameRaw: 'Бургер двойной', quantity: 2, unit: 'шт', price: 145000, sum: 290000 }),
      expect.objectContaining({ nameRaw: 'Яблоки Голден весовые', quantity: 0.535, unit: 'кг', price: 129000, sum: 69015 }),
    ]);
  });

  it('is what a saved answer is read back as', () => {
    expect(parseStoredReceipt(receipt, q)).toEqual(r);
  });

  it('waits when the OFD has not got the receipt yet', () => {
    const e = (() => {
      try {
        parseKofdReceipt({ data: { found: 0, ticket: null }, error: null }, q);
      } catch (err) {
        return err;
      }
    })();
    expect(e).toBeInstanceOf(OfdError);
    expect(e).toMatchObject({ code: 'notYet', retryable: true });
  });

  it('does not take a return for a purchase', () => {
    const ret = structuredClone(receipt);
    ret.data.ticket[3].text = '   Возврат продажи   ';
    expect(() => parseKofdReceipt(ret, q)).toThrow(/unsupportedOperation/);
  });
});

describe('how a printed receipt was paid (wave 11: cash goes to the cash account)', () => {
  const paidWith = (line: string) => {
    const json = JSON.parse(JSON.stringify(receipt));
    json.data.ticket = json.data.ticket.map((l: { text: string }) => (/Банковская карта:/.test(l.text) ? { ...l, text: line } : l));
    return parseKofdReceipt(json, q).paidInCash;
  };

  it('a card is no cash; «Наличные» with money and nothing by card is', () => {
    expect(parseKofdReceipt(receipt, q).paidInCash).toBeUndefined();
    expect(paidWith('    Наличные:                          3 590,00₸')).toBe(true);
    expect(paidWith('    Наличные:                              0,00₸')).toBeUndefined();
  });
});
