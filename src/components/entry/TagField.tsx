import { useTranslation } from 'react-i18next';
import type { StyleProp, ViewStyle } from 'react-native';

import { useKnownTags } from '@/hooks/useKnownValues';
import { normalizeTag } from '@/lib/notes';
import { suggestStores } from '@/lib/stores';

import { PillField } from './PillField';

/** An operation's tags, apart from its comment; suggested like "where": by category, then by how often. */
export function TagField({
  tags,
  onChange,
  draft,
  onDraft,
  categoryId = null,
  onFocus,
  onBlur,
  style,
  inset,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  draft?: string;
  onDraft?: (text: string) => void;
  categoryId?: number | null;
  onFocus?: () => void;
  onBlur?: () => void;
  style?: StyleProp<ViewStyle>;
  inset?: boolean;
}) {
  const { t } = useTranslation();
  const known = useKnownTags();
  return (
    <PillField
      icon="tag"
      values={tags}
      onChange={onChange}
      placeholder={t('add.tags')}
      normalize={normalizeTag}
      separator={/[\s,]$/}
      suggest={(query) => suggestStores(known, { query, categoryId, limit: 8 })}
      draft={draft}
      onDraft={onDraft}
      onFocus={onFocus}
      onBlur={onBlur}
      style={style}
      inset={inset}
    />
  );
}
