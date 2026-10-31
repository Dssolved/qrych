import type { TFunction } from 'i18next';

import { OfdError } from './ofd';

/** Errors are stored as `code|detail` (see OfdError.stored); turns one into a translated sentence. */
export function errorText(t: TFunction, stored: string | null | undefined): string {
  if (!stored) return '';
  const [code, detail = ''] = stored.split('|');
  return t(`ofd.${code}` as 'ofd.network', { detail, defaultValue: stored });
}

export function thrownText(t: TFunction, e: unknown): string {
  return e instanceof OfdError ? errorText(t, e.stored) : e instanceof Error ? e.message : String(e);
}
