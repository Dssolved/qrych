// Hermes has no Intl.PluralRules: i18next then knows only "one" and "other", and Russian reads "7 раза".
// A small stand-in for the two languages of the app.

type Category = 'one' | 'few' | 'many' | 'other';

export function pluralCategory(locale: string, n: number): Category {
  if (locale.startsWith('en')) return n === 1 ? 'one' : 'other';
  if (!Number.isInteger(n)) return 'other';
  const [tens, ones] = [n % 100, n % 10];
  if (ones === 1 && tens !== 11) return 'one';
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return 'few';
  return 'many';
}

const CATEGORIES: Category[] = ['one', 'few', 'many', 'other'];

class PluralRulesStandIn {
  private readonly locale: string;
  constructor(locale?: string | string[]) {
    this.locale = (Array.isArray(locale) ? locale[0] : locale) ?? 'ru';
  }
  select(n: number) {
    return pluralCategory(this.locale, n);
  }
  resolvedOptions() {
    return { locale: this.locale, pluralCategories: this.locale.startsWith('en') ? (['one', 'other'] as Category[]) : CATEGORIES };
  }
}

/** Installs the stand-in only where the real one is missing. */
export function ensurePluralRules(intl: { PluralRules?: unknown } = Intl) {
  if (!intl.PluralRules) intl.PluralRules = PluralRulesStandIn;
}
