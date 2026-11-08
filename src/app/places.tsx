import { useTranslation } from 'react-i18next';

import { StoreRules } from '@/components/StoreRules';
import { ValueList } from '@/components/ValueList';
import { deletePlace, placeCounts, renamePlace } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { updateSettings, useSettings } from '@/lib/settings';

export default function PlacesScreen() {
  const { t } = useTranslation();
  const { savedPlaces } = useSettings();
  const uses = useDbQuery(placeCounts, ['transactions']);
  return (
    <ValueList
      uses={uses}
      saved={savedPlaces}
      onSaved={(list) => updateSettings({ savedPlaces: list })}
      normalize={(raw) => raw.trim()}
      rename={renamePlace}
      remove={deletePlace}
      texts={{
        add: t('places.add'),
        name: t('places.name'),
        empty: t('places.empty'),
        deleteHint: t('places.deleteHint'),
        footer: uses.some((u) => u.locked) ? t('places.locked') : undefined,
      }}>
      <StoreRules />
    </ValueList>
  );
}
