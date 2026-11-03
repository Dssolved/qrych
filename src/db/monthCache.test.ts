import { describe, expect, it, vi } from 'vitest';

const listMonthTransactions = vi.fn((_month: string) => []);
const listMonthItemSums = vi.fn((_month: string) => []);
vi.mock('./analytics', () => ({ listMonthTransactions, listMonthItemSums }));
vi.mock('./useDbQuery', () => ({ getTablesVersion: () => 0 }));

const { monthView } = await import('./monthCache');

const cats = { fullName: () => '', icon: () => '', colorKey: () => null };

describe('month cache', () => {
  it('a seen month is not queried again until the tables change', () => {
    const a = monthView('2026-11', cats, 'Чек', 1);
    expect(monthView('2026-11', cats, 'Чек', 1)).toBe(a);
    expect(listMonthTransactions).toHaveBeenCalledTimes(1);
    // a write to transactions or items bumps the version
    expect(monthView('2026-11', cats, 'Чек', 2)).not.toBe(a);
    expect(listMonthTransactions).toHaveBeenCalledTimes(2);
  });

  it('new categories or language rebuild the month', () => {
    const a = monthView('2026-10', cats, 'Чек', 1);
    expect(monthView('2026-10', { ...cats }, 'Чек', 1)).not.toBe(a);
    expect(monthView('2026-10', cats, 'Receipt', 1)).not.toBe(a);
  });

  it('keeps only a few months', () => {
    for (const m of ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07']) monthView(m, cats, 'Чек', 1);
    listMonthTransactions.mockClear();
    monthView('2026-07', cats, 'Чек', 1);
    expect(listMonthTransactions).not.toHaveBeenCalled();
    monthView('2026-01', cats, 'Чек', 1);
    expect(listMonthTransactions).toHaveBeenCalledTimes(1);
  });
});
