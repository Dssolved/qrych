import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmSheet } from '@/components/ConfirmSheet';
import { Button } from '@/components/ui';
import { ValueList } from '@/components/ValueList';
import { deleteTag, keepOnlyTags, renameTag, tagCounts } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { defaultTagColors, defaultTags } from '@/lib/defaultTags';
import { normalizeTag } from '@/lib/notes';
import { useTagColor } from '@/hooks/useTagColor';
import { updateSettings, useSettings } from '@/lib/settings';
import { expenseColorKeys, usePalette } from '@/lib/theme';

export default function TagsScreen() {
  const { t } = useTranslation();
  const c = usePalette();
  const { savedTags, tagColors } = useSettings();
  const colorOf = useTagColor();
  const [resetAsk, setResetAsk] = useState(false);
  const uses = useDbQuery(tagCounts, ['items']);
  /** The colors without the given tag, for a color that moves or goes with it. */
  const others = (tag: string) => Object.fromEntries(Object.entries(tagColors).filter(([key]) => key !== tag));
  return (
    <ValueList
      uses={uses}
      saved={savedTags}
      onSaved={(list) => updateSettings({ savedTags: list })}
      normalize={normalizeTag}
      rename={(from, to) => {
        renameTag(from, to);
        // into a tag that exists: the two are one now, its color stays
        if (tagColors[from]) updateSettings({ tagColors: { [to]: tagColors[from], ...others(from) } });
      }}
      remove={(tag) => {
        deleteTag(tag);
        updateSettings({ tagColors: others(tag) });
      }}
      colors={{
        of: colorOf,
        choices: expenseColorKeys(c),
        title: t('tags.color'),
        pick: (tag, key) => updateSettings({ tagColors: key ? { ...tagColors, [tag]: key } : others(tag) }),
      }}
      texts={{ add: t('tags.add'), name: t('tags.name'), empty: t('tags.empty'), deleteHint: t('tags.deleteHint') }}
    >
      <Button title={t('tags.reset')} icon="refresh" onPress={() => setResetAsk(true)} />
      <ConfirmSheet
        visible={resetAsk}
        title={t('tags.resetTitle')}
        lines={[t('tags.resetText')]}
        confirm={t('categories.resetConfirm')}
        onClose={() => setResetAsk(false)}
        onConfirm={() => {
          setResetAsk(false);
          keepOnlyTags(defaultTags());
          updateSettings({ savedTags: defaultTags(), tagColors: defaultTagColors() });
        }}
      />
    </ValueList>
  );
}
