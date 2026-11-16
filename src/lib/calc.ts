// Tiny calculator for the amount keypad. The expression is a plain string like "1200+350,5×2":
// digits, "," as the decimal separator and the operators + − × ÷.

export const OPERATORS = ['+', '−', '×', '÷'] as const;
export type Operator = (typeof OPERATORS)[number];
export type CalcKey = Operator | ',' | '⌫' | '00' | `${number}`;

const isOp = (ch: string | undefined): ch is Operator => !!ch && (OPERATORS as readonly string[]).includes(ch);
const MAX_DIGITS = 9;

/** Applies one key press; returns the expression unchanged when the key makes no sense there. */
export function pressKey(expr: string, key: CalcKey): string {
  const last = expr.at(-1);
  const current = expr.split(/[+−×÷]/).at(-1) ?? '';

  if (key === '⌫') return expr.slice(0, -1);
  if (key === '00') return pressKey(pressKey(expr, '0'), '0'); // round amounts: 5 → 500 → 50 000
  if (isOp(key)) {
    if (!expr) return expr; // no leading operator: amounts are positive
    if (isOp(last)) return expr.slice(0, -1) + key; // pressing another operator replaces it
    if (last === ',') return expr.slice(0, -1) + key;
    return expr + key;
  }
  if (key === ',') {
    if (current.includes(',')) return expr;
    return expr + (current === '' ? '0,' : ',');
  }
  // digit
  const [whole, frac] = current.split(',');
  if (frac !== undefined && frac.length >= 2) return expr;
  if (frac === undefined && whole.length >= MAX_DIGITS) return expr;
  if (current === '0') return expr.slice(0, -1) + key; // no leading zeros
  return expr + key;
}

export const hasOperator = (expr: string) => /[+−×÷]./.test(expr);

/** Evaluates with the usual precedence; a dangling operator at the end is ignored. Null if invalid. */
export function evaluate(expr: string): number | null {
  const tokens = expr.replace(/[+−×÷,]$/, '').match(/\d+(?:,\d*)?|[+−×÷]/g);
  if (!tokens?.length) return null;

  // first pass: × and ÷
  const terms: (number | '+' | '−')[] = [];
  let i = 0;
  let acc = Number(tokens[i++].replace(',', '.'));
  while (i < tokens.length) {
    const op = tokens[i++] as Operator;
    const n = Number((tokens[i++] ?? '').replace(',', '.'));
    if (!Number.isFinite(n)) return null;
    if (op === '×') acc *= n;
    else if (op === '÷') {
      if (n === 0) return null;
      acc /= n;
    } else {
      terms.push(acc, op);
      acc = n;
    }
  }
  terms.push(acc);

  // second pass: + and −
  let result = terms[0] as number;
  for (let j = 1; j < terms.length; j += 2) {
    const n = terms[j + 1] as number;
    result = terms[j] === '+' ? result + n : result - n;
  }
  return Number.isFinite(result) ? Math.round(result * 100) / 100 : null;
}

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** "1200+350,5" -> "1 200 + 350,5" */
export function formatExpression(expr: string): string {
  if (!expr) return '0';
  return expr
    .split(/([+−×÷])/)
    .map((part) => {
      if (isOp(part)) return ` ${part} `;
      const [whole, frac] = part.split(',');
      return frac !== undefined ? `${group(whole)},${frac}` : group(whole);
    })
    .join('');
}

/** Amount in tenge -> expression to edit, e.g. 1250.5 -> "1250,5" */
export const toExpression = (tenge: number) => String(tenge).replace('.', ',');

/** The first key on a prefilled amount: a digit or "," starts a new number, an operator or ⌫ goes on from the old one. */
export function firstKeyOn(old: string, key: CalcKey): string {
  return /^[0-9,]/.test(key) ? pressKey('', key) : pressKey(old, key);
}
