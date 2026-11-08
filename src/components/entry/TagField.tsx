import { useTranslation } from 'react-i18next';
import type { StyleProp, ViewStyle } from 'react-native';

import { useKnownTags } from '@/hooks/useKnownValues';
import { useTagColor } from '@/hooks/useTagColor';
import { normalizeTag } from '@/lib/notes';
import { suggestStores, SUGGESTIONS_LIMIT } from '@/lib/stores';

import { PillField } from './PillField';
import type { SuggestionChip } from './Suggestions';

/** An operation's tags, apart from its comment; suggested like "where": by category, then by how often. */
export function TagField({
  tags,
  onChange,
  draft,
  onDraft,
  categoryId = null,
  placeholder,
  autoFocus,
  onChips,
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
  placeholder?: string;
  autoFocus?: boolean;
  onChips?: (chips: SuggestionChip[]) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  style?: StyleProp<ViewStyle>;
  inset?: boolean;
}) {
  const { t } = useTranslation();
  const known = useKnownTags();
  const colorOf = useTagColor();
  return (
    <PillField
      icon="tag"
      values={tags}
      onChange={onChange}
      placeholder={placeholder ?? t('add.tags')}
      normalize={normalizeTag}
      colorOf={colorOf}
      separator={/[\s,]$/}
      suggest={(query) => suggestStores(known, { query, categoryId, limit: SUGGESTIONS_LIMIT })}
      draft={draft}
      onDraft={onDraft}
      onFocus={onFocus}
      onBlur={onBlur}
      autoFocus={autoFocus}
      onChips={onChips}
      style={style}
      inset={inset}
    />
  );
}
