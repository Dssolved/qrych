import { describe, expect, it } from 'vitest';

import { type CalcKey, evaluate, formatExpression, hasOperator, pressKey } from './calc';

const type = (keys: string) => [...keys].reduce((e, k) => pressKey(e, k as CalcKey), '');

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
