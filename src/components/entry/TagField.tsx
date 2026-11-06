import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StyleProp, ViewStyle } from 'react-native';

import { IconButton } from '@/components/ui';
import { tagUses } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { normalizeTag, suggestTags } from '@/lib/notes';
import { useSettings } from '@/lib/settings';
import { usePalette } from '@/lib/theme';

import { PillField } from './PillField';
import { TagSettingsSheet } from './TagSettingsSheet';

/** An operation's tags, apart from its comment; the gear opens the list of all tags. */
export function TagField({
  tags,
  onChange,
  draft,
  onDraft,
  onFocus,
  onBlur,
  style,
  inset,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  draft?: string;
  onDraft?: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  style?: StyleProp<ViewStyle>;
  inset?: boolean;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const known = useDbQuery(tagUses, ['transactions']);
  const { tagOrder } = useSettings();
  const [settings, setSettings] = useState(false);

  return (
    <>
      <PillField
        icon="tag"
        values={tags}
        onChange={onChange}
        placeholder={t('add.tags')}
        normalize={normalizeTag}
        separator={/[\s,]$/}
        suggest={(query) => suggestTags(known, query, 8, tagOrder)}
        draft={draft}
        onDraft={onDraft}
        onFocus={onFocus}
        onBlur={onBlur}
        action={<IconButton icon="settings" size={20} color={c.muted} onPress={() => setSettings(true)} label={t('tags.title')} />}
        style={style}
        inset={inset}
      />
      {settings && (
        <TagSettingsSheet
          onClose={() => setSettings(false)}
          onDeleted={(tag) => onChange(tags.filter((x) => x !== tag))}
        />
      )}
    </>
  );
}
