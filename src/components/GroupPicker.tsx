import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Icon } from '@/components/Icon';
import { OperationRow } from '@/components/OperationRow';
import { Button } from '@/components/ui';
import { groupCandidates } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useKeyboardPadding } from '@/hooks/useKeyboardPadding';
import { useLocale } from '@/i18n';
import { formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

/**
 * Picks operations of the month to add to a group: the group's own day first, then the newest.
 * Checkboxes rather than dragging: two lists don't fit a phone screen, and several go in with one tap.
 */
type Props = {
  /** the group's date: "YYYY-MM-DD..." */
  day: string;
  /** operations already in the group */
  except: number[];
  onAdd: (ids: number[]) => void;
  onClose: () => void;
};

export function GroupPicker({ visible, ...props }: Props & { visible: boolean }) {
  const s = useStyles();
  // the sheet stays where it is whatever is found: the keyboard takes room from the list, inside it
  const aboveKeyboard = useKeyboardPadding();
  return (
    <BottomSheet visible={visible} onClose={props.onClose} style={[s.sheet, aboveKeyboard]} noInset>
      <Picker {...props} />
    </BottomSheet>
  );
}

/** Its own component: the search and the ticks start empty each time the sheet opens. */
function Picker({ day, except, onAdd }: Props) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const cats = useCategories();
  const month = day.slice(0, 7);
  const today = day.slice(0, 10);
  const all = useDbQuery(() => groupCandidates(month, except), ['transactions', 'items'], `${month}|${except.join()}`);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number[]>([]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = all.filter((row) =>
      !q ||
      [row.storeName, row.note, cats.fullName(row.categoryId), formatMoney(row.total), String(row.total / 100)].some((text) =>
        text?.toLowerCase().includes(q),
      ),
    );
    return [...found.filter((row) => row.occurredAt.startsWith(today)), ...found.filter((row) => !row.occurredAt.startsWith(today))];
  }, [all, query, cats, today]);


  const toggle = (id: number) => setPicked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <View style={s.body}>
        <Text style={s.title}>{t('group.pickTitle')}</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder={t('group.search')} placeholderTextColor={c.faint} style={s.search} returnKeyType="search" />
        <ScrollView style={s.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {rows.length === 0 && <Text style={s.empty}>{t('group.pickEmpty')}</Text>}
          {rows.map((row) => {
            const on = picked.includes(row.id);
            return (
              <OperationRow
                key={row.id}
                source={row.source}
                categoryId={row.categoryId}
                name={row.storeName ?? cats.fullName(row.categoryId)}
                meta={[formatDay(row.occurredAt, loc), row.note].filter(Boolean).join(' · ')}
                amount={formatMoney(row.total)}
                onPress={() => toggle(row.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                trailing={<View style={[s.check, on && s.checkOn]}>{on && <Icon name="check" size={16} color={c.onAccent} />}</View>}
              />
            );
          })}
        </ScrollView>
        <Button title={t('group.pickAdd', { n: picked.length })} variant="primary" disabled={picked.length === 0} onPress={() => onAdd(picked)} />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    sheet: { height: '88%' },
    body: { flex: 1, gap: 8 },
    title: { ...t.title, color: c.text },
    search: { ...t.body, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    empty: { ...t.body, color: c.muted, paddingVertical: 12 },
    list: { flex: 1 },
    check: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: c.accent, borderColor: c.accent },
  }),
);
