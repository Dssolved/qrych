import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type StyleProp, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { tagUses } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { normalizeTag, suggestTags } from '@/lib/notes';
import { makeStyles, usePalette } from '@/lib/theme';

import { Suggestions } from './Suggestions';

/**
 * An operation's tags, apart from its comment: pills (a tap removes one) and a field. A tag is added by
 * return, a space or a comma, or from the known tags that show up while the field is in focus.
 */
export function TagField({
  tags,
  onChange,
  onFocus,
  onBlur,
  style,
  inset,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  style?: StyleProp<ViewStyle>;
  /** the suggestions line up with a padded row */
  inset?: boolean;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const known = useDbQuery(tagUses, ['transactions']);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);

  const add = (raw: string) => {
    const tag = normalizeTag(raw);
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
    setText('');
  };
  const chips = focused
    ? suggestTags(known, normalizeTag(text), 8)
        .filter((tag) => !tags.includes(tag))
        .map((tag) => ({ label: tag, apply: () => add(tag) }))
    : [];

  return (
    <>
      <View style={[s.row, style]}>
        <Icon name="tag" size={20} color={c.muted} />
        <View style={s.field}>
          {tags.map((tag) => (
            <Tap
              key={tag}
              onPress={() => onChange(tags.filter((x) => x !== tag))}
              scaleTo={0.95}
              accessibilityLabel={`${t('common.delete')}: ${tag}`}
              style={s.pill}>
              <Text style={s.pillText} numberOfLines={1}>
                {tag}
              </Text>
              <Icon name="close" size={12} color={c.accent} />
            </Tap>
          ))}
          <TextInput
            value={text}
            onChangeText={(v) => (/[\s,]$/.test(v) ? add(v) : setText(v))}
            onSubmitEditing={() => add(text)}
            submitBehavior="submit"
            onFocus={() => {
              setFocused(true);
              onFocus?.();
            }}
            onBlur={() => {
              setFocused(false);
              add(text);
              onBlur?.();
            }}
            placeholder={tags.length ? '' : t('add.tags')}
            placeholderTextColor={c.faint}
            returnKeyType="done"
            autoCapitalize="none"
            style={s.input}
          />
        </View>
      </View>
      {chips.length > 0 && <Suggestions chips={chips} inset={inset} />}
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    field: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingVertical: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 200 },
    pillText: { ...t.subhead, color: c.accent, flexShrink: 1 },
    input: { ...t.body, color: c.text, flexGrow: 1, minWidth: 80, paddingVertical: 6 },
  }),
);
