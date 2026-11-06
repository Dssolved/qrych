import { useTranslation } from 'react-i18next';

import { ValueList } from '@/components/ValueList';
import { deleteTag, renameTag, tagCounts } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { normalizeTag } from '@/lib/notes';
import { updateSettings, useSettings } from '@/lib/settings';

export default function TagsScreen() {
  const { t } = useTranslation();
  const { savedTags } = useSettings();
  const uses = useDbQuery(tagCounts, ['transactions']);
  return (
    <ValueList
      uses={uses}
      saved={savedTags}
      onSaved={(list) => updateSettings({ savedTags: list })}
      normalize={normalizeTag}
      rename={renameTag}
      remove={deleteTag}
      texts={{ add: t('tags.add'), name: t('tags.name'), empty: t('tags.empty'), deleteHint: t('tags.deleteHint') }}
    />
  );
}
