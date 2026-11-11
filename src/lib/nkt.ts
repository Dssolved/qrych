// The national catalog of goods (nationalcatalog.kz): a product card by its NTIN, the code receipts carry.
// Uses the site's own public search, which needs no key; it is not the official API (that one needs a
// key from an account), so its shape is checked and anything unexpected reads as "unavailable": the
// dictionary keeps working (DECISIONS «Автокатегории: Нацкаталог и типы товара»).

import type { CatalogCard } from './catalogType';
import { fromLocalIso } from './dates';

const SEARCH_URL = 'https://nationalcatalog.kz/gw/search/api/v1/search';
const NO_CATEGORY = 'без октру';

/** The catalog did not answer or answered in a shape we do not know: try again later. */
export class NktUnavailable extends Error {}

type SearchItem = {
  ntin?: string | null;
  nameRu?: string | null;
  shortNameRu?: string | null;
  categoryNameRuL1?: string | null;
  categoryNameRuL2?: string | null;
  categoryNameRuL3?: string | null;
  categoryNameRuL4?: string | null;
  attributes?: { code?: string | null; value?: string | null }[] | null;
};

/** The card of the answer that is exactly this NTIN, or null when the catalog has no such product. */
export function parseSearch(json: unknown, ntin: string): CatalogCard | null {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new NktUnavailable('format');
  const item = (items as SearchItem[]).find((it) => it?.ntin === ntin);
  if (!item) return null;
  const categories: string[] = [];
  for (const name of [item.categoryNameRuL1, item.categoryNameRuL2, item.categoryNameRuL3, item.categoryNameRuL4]) {
    const clean = name?.trim();
    // repeated levels ("Печенье/Сухари/Вафли" twice) say nothing new
    if (clean && clean.toLowerCase() !== NO_CATEGORY && categories[categories.length - 1] !== clean) categories.push(clean);
  }
  const tnved = item.attributes?.find((a) => a?.code === 'tnved')?.value?.trim() || null;
  const name = (item.nameRu || item.shortNameRu)?.replace(/\s+/g, ' ').trim() || null;
  return { name, tnved, categories };
}

/** Asks the catalog for one product. Throws NktUnavailable when there is no usable answer. */
export async function fetchCatalogCard(ntin: string, timeoutMs = 10_000): Promise<CatalogCard | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(SEARCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: ntin,
        withAttributesFilter: false,
        withCategoriesFilter: false,
        attributes: {},
        baseNtin: null,
        page: 0,
        size: 3,
        sort: 'relevance',
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new NktUnavailable(`http ${res.status}`);
    return parseSearch(await res.json(), ntin);
  } catch (e) {
    throw e instanceof NktUnavailable ? e : new NktUnavailable(e instanceof Error ? e.message : String(e));
  } finally {
    clearTimeout(timer);
  }
}

/** "the catalog has no such product" is asked again after this: the catalog grows */
const MISSING_RETRY_DAYS = 30;
const MINUTE = 60_000;

/** The pause after a failed ask: 2, 4, 8… minutes, at most a day. */
export const retryAfterMs = (attempts: number) => Math.min(2 ** Math.max(1, attempts) * MINUTE, 24 * 60 * MINUTE);

/** Whether a product is to be asked now. */
export function isDue(p: { status: string; attempts: number; checkedAt: string } | undefined, now: Date): boolean {
  if (!p) return true;
  // local time without a zone, read the way the rest of the app reads it (R10)
  const since = now.getTime() - fromLocalIso(p.checkedAt).getTime();
  if (p.status === 'error') return since >= retryAfterMs(p.attempts);
  if (p.status === 'missing') return since >= MISSING_RETRY_DAYS * 24 * 60 * MINUTE;
  return false;
}
