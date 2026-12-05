// Kaspi posts one push two or three times within a second (it updates the one already shown, and Android hands
// every update to the collector), with a different post time — so a different uid. Purchases and cancels carry
// «Доступно»: a real second purchase of the same sum shows another balance, so the same title and text within
// a few seconds is the same push (ROADMAP «Пуши Kaspi», выгрузка 2026-12-05).
import { sql } from 'drizzle-orm';

import { db } from './client';

/** Within this many seconds the same title and text is one push. */
const SAME_PUSH_S = 10;

type Tx = Pick<typeof db, 'get'>;

/** A push with this package, title and text is already saved within a few seconds of postedAt. */
export function isDuplicatePush(t: Tx, p: { package: string; title: string | null; text: string | null; postedAt: string }): boolean {
  return !!t.get(sql`
    SELECT 1 FROM bank_notifications
    WHERE package = ${p.package} AND title IS ${p.title} AND text IS ${p.text}
      AND abs(julianday(posted_at) - julianday(${p.postedAt})) * 86400 <= ${SAME_PUSH_S}
    LIMIT 1`);
}

/**
 * The duplicates saved before the filter: of each bunch the one that went furthest stays (written > skipped >
 * waiting), the earliest of equals; the rest go if nothing was written from them. Returns how many went.
 */
export function removeDuplicatePushes(): number {
  const rank = (a: string) => sql.raw(`(CASE WHEN ${a}.transaction_id IS NOT NULL THEN 2 WHEN ${a}.state = 'skipped' THEN 1 ELSE 0 END)`);
  const res = db.run(sql`
    DELETE FROM bank_notifications AS r
    WHERE r.transaction_id IS NULL AND r.state <> 'done' AND EXISTS (
      SELECT 1 FROM bank_notifications AS o
      WHERE o.id <> r.id AND o.package = r.package AND o.title IS r.title AND o.text IS r.text
        AND abs(julianday(o.posted_at) - julianday(r.posted_at)) * 86400 <= ${SAME_PUSH_S}
        AND (${rank('o')} > ${rank('r')} OR (${rank('o')} = ${rank('r')} AND o.id < r.id))
    )`);
  return res.changes;
}
