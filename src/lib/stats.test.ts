import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const s = await import('./stats');

// synthetic categories: 1 = food (10, 11 under it), 2 = rent (fixed, 20 under it), 3 = cafe
const ROOT: Record<number, number> = { 1: 1, 10: 1, 11: 1, 2: 2, 20: 2, 3: 3 };
const rootOf = (id: number) => ROOT[id] ?? null;
const isFixed = (id: number) => rootOf(id) === 2;
const T = 100; // tiyn in a tenge

describe('usual level', () => {
  const units = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09'];

  it('averages six months before the selected one', () => {
    const totals = new Map(units.map((u) => [u, 200_000 * T]));
    const sums = units.flatMap((unit) => [
      { unit, categoryId: 20, sum: 150_000 * T },
      { unit, categoryId: 10, sum: 30_000 * T },
      { unit, categoryId: 3, sum: 20_000 * T },
    ]);
    const u = s.usualLevel(units, totals, sums, rootOf, isFixed)!;
    expect(u.units).toHaveLength(6);
    expect(u.total).toBe(200_000 * T);
    expect(u.fixed).toBe(150_000 * T);
    expect(u.byRoot.get(1)).toBe(30_000 * T);
    expect(u.byCategory.get(10)).toBe(30_000 * T);
  });

  it('a fixed subcategory of an everyday section counts as fixed, its siblings do not', () => {
    const totals = new Map(units.map((u) => [u, 50_000 * T]));
    const sums = units.flatMap((unit) => [
      { unit, categoryId: 11, sum: 20_000 * T },
      { unit, categoryId: 10, sum: 30_000 * T },
    ]);
    const subFixed = (id: number) => id === 11 || rootOf(id) === 2;
    expect(s.usualLevel(units, totals, sums, rootOf, subFixed)!.fixed).toBeCloseTo(20_000 * T);
    expect(s.fixedByUnit(sums, subFixed).get(units[0])).toBe(20_000 * T);
  });

  it('skips months without data: the history may start inside the window', () => {
    const totals = new Map([
      ['2026-06', 100 * T],
      ['2026-07', 200 * T],
      ['2026-09', 300 * T],
    ]);
    const sums = [
      { unit: '2026-06', categoryId: 10, sum: 100 * T },
      { unit: '2026-09', categoryId: 10, sum: 300 * T },
    ];
    const u = s.usualLevel(units, totals, sums, rootOf, isFixed)!;
    expect(u.units).toEqual(['2026-06', '2026-07', '2026-09']);
    expect(u.total).toBe(200 * T);
    // a category missing from a counted month counts as zero there
    expect(u.byRoot.get(1)).toBeCloseTo((400 * T) / 3);
  });

  it('has nothing to compare with under three months of data', () => {
    const totals = new Map([
      ['2026-08', 100 * T],
      ['2026-09', 100 * T],
    ]);
    expect(s.usualLevel(units, totals, [], rootOf, isFixed)).toBeNull();
    // a year is compared with the one before: one unit is enough there
    expect(s.usualLevel(['2025'], new Map([['2025', 5 * T]]), [], rootOf, isFixed, 1)?.total).toBe(5 * T);
  });

  it('change against the usual level', () => {
    expect(s.change(96, 100)).toBeCloseTo(-0.04);
    expect(s.change(100, null)).toBeNull();
    expect(s.change(100, 0)).toBeNull();
  });
});

describe('forecast of the unfinished month', () => {
  it('fixed at the usual level plus everyday at the pace', () => {
    // 10 days of 30: rent not paid yet, 40 000 spent on everyday things
    expect(s.forecast({ total: 40_000, fixed: 0, usualFixed: 150_000, elapsed: 10, days: 30 })).toBe(150_000 + 120_000);
  });

  it('takes the paid fixed part when it is more than usual', () => {
    expect(s.forecast({ total: 210_000, fixed: 170_000, usualFixed: 150_000, elapsed: 10, days: 30 })).toBe(170_000 + 120_000);
  });

  it('without a usual level the fixed part is what is paid', () => {
    expect(s.forecast({ total: 50_000, fixed: 20_000, usualFixed: null, elapsed: 15, days: 30 })).toBe(20_000 + 60_000);
  });
});

describe('forecast in the trend chart', () => {
  const totals = new Map([
    ['2026-08', 200],
    ['2026-09', 200],
    ['2026-10', 200],
    ['2026-11', 40],
  ]);
  const fixed = new Map([
    ['2026-08', 150],
    ['2026-09', 150],
    ['2026-10', 150],
  ]);

  it('waits for the 7th day', () => {
    expect(s.monthForecast('2026-11', totals, fixed, new Date(2026, 10, 6))).toBeNull();
  });

  it('usual fixed part of the months before plus everyday at the pace', () => {
    // 40 in 10 days of 30, rent not paid yet: 150 + 120
    expect(s.monthForecast('2026-11', totals, fixed, new Date(2026, 10, 10))).toBe(270);
    expect(s.monthForecast('2026-11', totals, fixed, new Date(2026, 10, 10), true)).toBe(120);
  });

  it('none for a month with nothing recorded yet: there is no pace to go by', () => {
    expect(s.monthForecast('2026-12', totals, fixed, new Date(2026, 11, 10))).toBeNull();
  });
});

describe('chart step', () => {
  it('months up to two years, quarters up to eight, then years', () => {
    expect(s.chartStep(12)).toBe('month');
    expect(s.chartStep(24)).toBe('month');
    expect(s.chartStep(25)).toBe('quarter');
    expect(s.chartStep(47)).toBe('quarter');
    expect(s.chartStep(96)).toBe('quarter');
    expect(s.chartStep(97)).toBe('year');
  });

  it('buckets months into quarters and years, the current one partial', () => {
    const totals = new Map([
      ['2022-12', 10],
      ['2023-01', 1],
      ['2023-02', 2],
      ['2023-03', 3],
      ['2023-04', 4],
    ]);
    const bars = s.stepBars('2022-12-05', '2023-05-01', totals, 'quarter', '2023-04');
    expect(bars.map((b) => [b.key, b.value, b.partial])).toEqual([
      ['2022-Q4', 10, false],
      ['2023-Q1', 6, false],
      ['2023-Q2', 4, true],
    ]);
    expect(s.stepBars('2022-12-05', '2023-05-01', totals, 'year', '2023-04').map((b) => b.key)).toEqual(['2022', '2023']);
  });

  it('a bucket opens as its own range', () => {
    expect(s.stepRange('2026-Q4')).toEqual({ start: '2026-10-01', end: '2027-01-01' });
    expect(s.stepRange('2026-Q1')).toEqual({ start: '2026-01-01', end: '2026-04-01' });
    expect(s.stepRange('2025')).toEqual({ start: '2025-01-01', end: '2026-01-01' });
    expect(s.stepRange('2026-12')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });
});

describe('"the rest" of the donut', () => {
  const b = (id: number, sum: number) => ({ id, sum });

  it('folds categories under 3% when there are at least two', () => {
    const { shown, rest } = s.foldSmall([b(1, 600), b(2, 370), b(3, 20), b(4, 10)], 1000);
    expect(shown.map((x) => x.id)).toEqual([1, 2]);
    expect(rest.map((x) => x.id)).toEqual([3, 4]);
  });

  it('a single small category stays itself', () => {
    const { shown, rest } = s.foldSmall([b(1, 700), b(2, 280), b(3, 20)], 1000);
    expect(shown).toHaveLength(3);
    expect(rest).toEqual([]);
  });

  it('exactly 3% is not small', () => {
    expect(s.foldSmall([b(1, 940), b(2, 30), b(3, 30)], 1000).rest).toEqual([]);
  });
});

describe('category badges', () => {
  it('shows a change of 25% or more by at least 5 000 ₸', () => {
    // usually 37 000, now 51 060: +38%, +14 060 ₸
    expect(s.badge(51_060 * T, 37_000 * T)).toBeCloseTo(0.38);
    expect(s.badge(20_350 * T, 37_000 * T)).toBeCloseTo(-0.45);
    expect(s.badge(25_000 * T, 20_000 * T)).toBeCloseTo(0.25);
  });

  it('nothing for a small change or a small difference', () => {
    // +20%: under the percent threshold
    expect(s.badge(120_000 * T, 100_000 * T)).toBeNull();
    // −93% of an irregular 4 000 ₸: only 3 720 ₸ of difference
    expect(s.badge(280 * T, 4_000 * T)).toBeNull();
    // +150% but only +3 000 ₸
    expect(s.badge(5_000 * T, 2_000 * T)).toBeNull();
    expect(s.badge(5_000 * T, null)).toBeNull();
    expect(s.badge(5_000 * T, 0)).toBeNull();
  });

  it('the subcategory that grew most in tenge', () => {
    const usual = new Map<number | null, number>([
      [10, 1000],
      [11, 100],
    ]);
    const now = [
      { categoryId: 10, sum: 1300 },
      { categoryId: 11, sum: 350 },
    ];
    expect(s.biggestMover(now, usual, [10, 11], 1)).toBe(10);
    expect(s.biggestMover(now, usual, [10, 11], -1)).toBeNull();
  });
});

describe('average month by year', () => {
  const totals = new Map<string, number>();
  // Dec 2022 (start of history), 2023 at 100, 2024 at 150 (one month empty), 2026 Jan–Oct at 200
  totals.set('2022-12', 50);
  for (let m = 1; m <= 12; m++) totals.set(`2023-${String(m).padStart(2, '0')}`, 100);
  for (let m = 1; m <= 12; m++) if (m !== 6) totals.set(`2024-${String(m).padStart(2, '0')}`, 150);
  for (let m = 1; m <= 10; m++) totals.set(`2026-${String(m).padStart(2, '0')}`, 200);
  const months = [...totals.keys(), '2024-06'].sort();

  it('averages the months with data of each year', () => {
    const years = s.yearlyAverages(months, totals);
    // 2022 has a single month: too little for an average month
    expect(years.map((y) => [y.year, y.avg, y.months, y.full])).toEqual([
      ['2023', 100, 12, true],
      ['2024', 150, 11, true],
      ['2026', 200, 10, false],
    ]);
  });

  it('compares the first full year with the last one', () => {
    const cmp = s.yearsCompared(s.yearlyAverages(months, totals))!;
    expect([cmp.from.year, cmp.to.year]).toEqual(['2023', '2026']);
    expect(cmp.change).toBeCloseTo(1);
  });

  it('needs two full years', () => {
    const short = months.filter((m) => m < '2024');
    expect(s.yearsCompared(s.yearlyAverages(short, totals))).toBeNull();
  });

  it('per month average skips empty months', () => {
    expect(s.monthlyAverage(['2024-05', '2024-06', '2024-07'], totals)).toBe(150);
    expect(s.monthlyAverage(['2025-01'], totals)).toBeNull();
  });
});

describe('levels and the first month of history', () => {
  it('rounds levels to 1 000 ₸ from 10 000 ₸, to 100 ₸ below', () => {
    expect(s.roundLevel(231_624 * T)).toBe(232_000 * T);
    expect(s.roundLevel(209_754 * T)).toBe(210_000 * T);
    expect(s.roundLevel(10_000 * T)).toBe(10_000 * T);
    expect(s.roundLevel(9_949 * T)).toBe(9_900 * T);
    expect(s.roundLevel(4_286 * T)).toBe(4_300 * T);
  });

  it('a history begun after the 5th leaves its first month incomplete', () => {
    expect(s.partialFirstMonth('2022-12-26')).toBe('2022-12');
    expect(s.partialFirstMonth('2022-12-05')).toBeNull();
    expect(s.partialFirstMonth('2022-12-01')).toBeNull();
    expect(s.partialFirstMonth(null)).toBeNull();
  });

  it('a year with under three full months with data is left out of the averages', () => {
    const totals = new Map([
      ['2023-01', 100],
      ['2023-02', 100],
      ['2024-01', 200],
      ['2024-02', 200],
      ['2024-03', 200],
    ]);
    expect(s.yearlyAverages([...totals.keys()], totals).map((y) => y.year)).toEqual(['2024']);
  });

  it('a year too narrow for its group label is shortened', () => {
    expect(s.groupLabel('2022', 1, 17)).toBe('’22');
    expect(s.groupLabel('2023', 4, 17)).toBe('2023');
    expect(s.groupLabel('2022', 1, 4)).toBe('2022');
  });
});

describe('numbers', () => {
  it('shortens millions', () => {
    expect(s.millions(956_234_500, 'ru-RU')).toBe('9,56');
    expect(s.millions(956_234_500, 'en-US')).toBe('9.56');
    expect(s.millions(1_000_000_00, 'ru-RU')).toBe('1');
    expect(s.millions(12_345_678_900, 'ru-RU')).toBe('123');
    expect(s.millions(99_999_900, 'ru-RU')).toBeNull();
  });

  it('rounds to whole tenge', () => {
    expect(s.wholeTenge(21_674_350)).toBe(21_674_400);
    expect(s.wholeTenge(149)).toBe(100);
  });
});
