import type { TFunction } from 'i18next';

/** The unit names receipts come with (OFDs write them in Russian, sometimes in full) → our key. */
const KNOWN: Record<string, 'pcs' | 'kg' | 'g' | 'l' | 'ml' | 'm' | 'pack'> = {
  шт: 'pcs',
  штука: 'pcs',
  кг: 'kg',
  килограмм: 'kg',
  г: 'g',
  гр: 'g',
  грамм: 'g',
  л: 'l',
  литр: 'l',
  мл: 'ml',
  м: 'm',
  метр: 'm',
  уп: 'pack',
  упаковка: 'pack',
};

/** A receipt's quantity as the language writes numbers: "0,535" in Russian, "0.535" in English. */
export const formatQuantity = (n: number, loc: string) => n.toLocaleString(loc, { maximumFractionDigits: 3 });

/**
 * A receipt's unit in the interface language: "шт" reads "pcs" in English. One we do not know stays
 * as the receipt wrote it; none at all is a piece.
 */
export function unitLabel(unit: string | null | undefined, t: TFunction): string {
  const raw = unit?.trim();
  if (!raw) return t('units.pcs');
  const key = KNOWN[raw.toLowerCase().replace(/\.$/, '')];
  return key ? t(`units.${key}`) : raw;
}
