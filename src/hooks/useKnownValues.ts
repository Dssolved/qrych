import { useMemo } from 'react';

import { storeUses, tagUses } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useSettings } from '@/lib/settings';
import { withSaved } from '@/lib/stores';

/** Tags to suggest: the ones in use and the ones added in settings. */
export function useKnownTags() {
  const uses = useDbQuery(tagUses, ['transactions', 'items']);
  const { savedTags } = useSettings();
  return useMemo(() => withSaved(uses, savedTags), [uses, savedTags]);
}

/** Places to suggest: the ones in use and the ones added in settings. */
export function useKnownPlaces() {
  const uses = useDbQuery(storeUses, ['transactions', 'items']);
  const { savedPlaces } = useSettings();
  return useMemo(() => withSaved(uses, savedPlaces), [uses, savedPlaces]);
}
