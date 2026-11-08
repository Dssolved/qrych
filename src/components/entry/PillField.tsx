import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type StyleProp, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { makeStyles, usePalette } from '@/lib/theme';

import { type SuggestionChip, Suggestions } from './Suggestions';

/**
 * Several short values as pills (a tap removes one) and a field for the next. A value is added by return or
 * a separator typed at the end, or from the suggestions that show up while the field is in focus.
 * What is typed but not added yet is added on leaving the field and the screen; a screen with its own Save
 * passes `draft` and `onDraft` to add it there. `plain` values read as text through a dot, and turn into
 * removable ones when the field is tapped.
 */
export function PillField({
  icon,
  values,
  onChange,
  placeholder,
  normalize,
  separator,
  suggest,
  draft,
  onDraft,
  onFocus,
  onBlur,
  autoFocus,
  plain,
  colorOf,
  onChips,
  style,
  inset,
}: {
  icon: IconName;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
  normalize: (raw: string) => string;
  /** typed at the end of the text, adds the value */
  separator: RegExp;
  suggest: (query: string) => string[];
  draft?: string;
  onDraft?: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  /** values as plain text until the field is tapped */
  plain?: boolean;
  /** a value's own color instead of the accent */
  colorOf?: (value: string) => string;
  /** the screen shows the suggestions itself: they are handed over instead of drawn under the field */
  onChips?: (chips: SuggestionChip[]) => void;
  style?: StyleProp<ViewStyle>;
  /** the suggestions line up with a padded row */
  inset?: boolean;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [ownText, setOwnText] = useState('');
  const text = draft ?? ownText;
  const setText = onDraft ?? setOwnText;
  const [focused, setFocused] = useState(false);

  const add = (raw: string) => {
    const value = normalize(raw);
    if (value && !values.includes(value)) onChange([...values, value]);
    setText('');
  };

  // going back with the keyboard open does not always end the edit first
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    pending.current = draft === undefined && ownText ? () => add(ownText) : null;
  });
  useEffect(() => () => pending.current?.(), []);

  const chips: SuggestionChip[] = focused
    ? suggest(normalize(text))
        .filter((value) => !values.includes(value))
        .map((value) => ({ label: value, apply: () => add(value), color: colorOf?.(value) }))
    : [];
  const chipsKey = [...chips.map((chip) => chip.label), '|', ...values].join();
  useEffect(() => {
    onChips?.(chips);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chipsKey]);

  return (
    <>
      <View style={[s.row, style]}>
        <Icon name={icon} size={20} color={c.muted} />
        {plain && !focused && values.length > 0 ? (
          <Tap onPress={() => setFocused(true)} scaleTo={1} style={s.summary}>
            <Text style={s.summaryText}>{values.join(' · ')}</Text>
          </Tap>
        ) : (
        <View style={s.field}>
          {values.map((value) => {
            const color = plain ? c.muted : (colorOf?.(value) ?? c.accent);
            return (
              <Tap
                key={value}
                onPress={() => onChange(values.filter((x) => x !== value))}
                scaleTo={0.95}
                accessibilityLabel={`${t('common.delete')}: ${value}`}
                style={[s.pill, plain ? s.plainPill : { borderColor: color }]}>
                <Text style={[s.pillText, { color: plain ? c.text : color }]} numberOfLines={1}>
                  {value}
                </Text>
                <Icon name="close" size={12} color={color} />
              </Tap>
            );
          })}
          <TextInput
            value={text}
            onChangeText={(v) => (separator.test(v) ? add(v) : setText(v))}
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
            placeholder={values.length ? '' : placeholder}
            placeholderTextColor={c.faint}
            returnKeyType="done"
            autoFocus={autoFocus || (plain && focused)}
            style={s.input}
          />
        </View>
        )}
      </View>
      {!onChips && chips.length > 0 && <Suggestions chips={chips} inset={inset} />}
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    field: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingVertical: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 200 },
    pillText: { ...t.subhead, flexShrink: 1 },
    plainPill: { borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
    summary: { flex: 1, paddingVertical: 12 },
    summaryText: { ...t.body, color: c.text },
    input: { ...t.body, color: c.text, flexGrow: 1, minWidth: 80, paddingVertical: 6 },
  }),
);
