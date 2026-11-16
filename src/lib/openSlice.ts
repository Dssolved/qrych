import type { Slice } from '@/db/analytics';
import type { Kind } from '@/db/schema';

import { openScreen } from './nav';
import type { Period } from './period';

/** Opens a slice screen — a tag, a place, a product (components/SliceScreen); without a period it shows all time. */
export function openSlice(slice: Slice, opts: { title?: string; period?: Period; kind?: Kind } = {}) {
  const period = opts.period ? { start: opts.period.start, end: opts.period.end, pk: opts.period.kind } : {};
  const kind = opts.kind ?? 'expense';
  if (slice.by === 'product') openScreen({ pathname: '/product', params: { key: slice.value, name: opts.title ?? slice.value, kind, ...period } });
  else openScreen({ pathname: slice.by === 'tag' ? '/tag' : '/place', params: { name: slice.value, kind, ...period } });
}
