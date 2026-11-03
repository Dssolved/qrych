import { describe, expect, it } from 'vitest';

import { tileLines } from './labels';

describe('tile labels', () => {
  it('breaks only between words', () => {
    expect(tileLines('Коммунальные услуги')).toEqual(['Коммунальные', 'услуги']);
    expect(tileLines('Хлеб и выпечка')).toEqual(['Хлеб и', 'выпечка']);
    expect(tileLines('Мебель и техника для дома')).toEqual(['Мебель и', 'техника для дома']);
  });

  it('one word stays one line', () => {
    expect(tileLines('Подарки')).toEqual(['Подарки']);
  });
});
