import type { TFunction } from 'i18next';

import { isCertificateFailure, OfdError } from './ofd';

/** Errors are stored as `code|detail` (see OfdError.stored); turns one into a translated sentence. */
export function errorText(t: TFunction, stored: string | null | undefined): string {
  if (!stored) return '';
  const [stored0, detail = ''] = stored.split('|');
  // saved as «network» before the certificate had a code of its own
  const code = stored0 === 'network' && isCertificateFailure(detail) ? 'certificate' : stored0;
  return t(`ofd.${code}` as 'ofd.network', { detail, defaultValue: stored });
}

export function thrownText(t: TFunction, e: unknown): string {
  return e instanceof OfdError ? errorText(t, e.stored) : e instanceof Error ? e.message : String(e);
}
