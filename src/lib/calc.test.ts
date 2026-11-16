import { describe, expect, it } from 'vitest';

import { type CalcKey, evaluate, firstKeyOn, formatExpression, hasOperator, pressKey } from './calc';

const type = (keys: string) => [...keys].reduce((e, k) => pressKey(e, k as CalcKey), '');

describe('firstKeyOn (a prefilled sum)', () => {
  const on = firstKeyOn;
  it('a digit replaces the old sum', () => expect(on('1200', '5')).toBe('5'));
  it('"00" and "," start a new number too', () => {
    expect(on('1200', '00')).toBe('0');
    expect(on('1200', ',')).toBe('0,');
  });
  it('an operator goes on from the old sum', () => {
    expect(on('1200', '−')).toBe('1200−');
    expect(evaluate(type('1200−150'))).toBe(1050);
  });
  it('⌫ edits the old sum', () => expect(on('1200', '⌫')).toBe('120'));
  it('a sum with kopecks at the limit still gets replaced', () => expect(on('12,55', '7')).toBe('7'));
});

describe('pressKey', () => {
  it('builds numbers and expressions', () => {
    expect(type('1200+350')).toBe('1200+350');
    expect(type('12,505')).toBe('12,50'); // two decimals max
    expect(type(',5')).toBe('0,5');
    expect(type('007')).toBe('7');
  });

  it('keeps operators sane', () => {
    expect(type('+5')).toBe('5'); // no leading operator
    expect(type('5+×3')).toBe('5×3'); // second operator replaces the first
    expect(type('5,+3')).toBe('5+3');
    expect(type('1,2,3')).toBe('1,23');
  });

  it('double zero', () => {
    expect(pressKey('5', '00')).toBe('500');
    expect(pressKey('', '00')).toBe('0'); // no leading zeros
    expect(pressKey('1,5', '00')).toBe('1,50'); // two decimals max
  });

  it('backspace', () => {
    expect(pressKey('12+', '⌫')).toBe('12');
  });
});

describe('evaluate', () => {
  it('respects precedence', () => {
    expect(evaluate('2+3×4')).toBe(14);
    expect(evaluate('100−20÷4')).toBe(95);
    expect(evaluate('1200+350,5')).toBe(1550.5);
  });

  it('ignores a dangling operator and rejects nonsense', () => {
    expect(evaluate('100+')).toBe(100);
    expect(evaluate('')).toBeNull();
    expect(evaluate('5÷0')).toBeNull();
  });

  it('rounds to tiyn', () => {
    expect(evaluate('10÷3')).toBe(3.33);
  });
});

describe('formatting', () => {
  it('groups thousands and spaces operators', () => {
    expect(formatExpression('1200+350,5')).toBe('1 200 + 350,5');
    expect(formatExpression('')).toBe('0');
  });

  it('detects real operations', () => {
    expect(hasOperator('100+')).toBe(false);
    expect(hasOperator('100+5')).toBe(true);
  });
});
