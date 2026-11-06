import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { Button, EmojiTile } from '@/components/ui';
import { splitCandidates } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

import { ReceiptTile } from './ReceiptIcon';

/**
 * Picks operations of the month to add to a split: the split's own day first, then the newest.
 * Checkboxes rather than dragging: two lists don't fit a phone screen, and several go in with one tap.
 */
export function SplitPicker({
  day,
  except,
  onAdd,
  onClose,
}: {
  /** the split's date: "YYYY-MM-DD..." */
  day: string;
  /** operations already in the split */
  except: number[];
  onAdd: (ids: number[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const cats = useCategories();
  const insets = useSafeAreaInsets();
  const month = day.slice(0, 7);
  const today = day.slice(0, 10);
  const all = useDbQuery(() => splitCandidates(month, except), ['transactions', 'items'], `${month}|${except.join()}`);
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
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.handle} />
        <Text style={s.title}>{t('split.pickTitle')}</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder={t('split.search')} placeholderTextColor={c.faint} style={s.search} returnKeyType="search" />
        {rows.length === 0 && <Text style={s.empty}>{t('split.pickEmpty')}</Text>}
        <ScrollView style={s.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {rows.map((row) => {
            const on = picked.includes(row.id);
            return (
              <Tap key={row.id} highlight onPress={() => toggle(row.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={s.row}>
                {row.source === 'qr' ? (
                  <ReceiptTile colorKey={cats.colorKey(row.categoryId)} size={36} />
                ) : (
                  <EmojiTile emoji={cats.icon(row.categoryId)} colorKey={cats.colorKey(row.categoryId)} size={36} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={s.name} numberOfLines={1}>
                    {row.storeName ?? cats.fullName(row.categoryId)}
                  </Text>
                  <Text style={s.meta} numberOfLines={1}>
                    {[formatDay(row.occurredAt, loc), row.note].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={s.sum}>{formatMoney(row.total)}</Text>
                <View style={[s.check, on && s.checkOn]}>{on && <Icon name="check" size={16} color={c.onAccent} />}</View>
              </Tap>
            );
          })}
        </ScrollView>
        <Button title={t('split.pickAdd', { n: picked.length })} variant="primary" disabled={picked.length === 0} onPress={() => onAdd(picked)} />
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, gap: 8, maxHeight: '85%' },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.title, color: c.text },
    search: { ...t.body, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    empty: { ...t.body, color: c.muted, paddingVertical: 12 },
    list: { flexGrow: 0, flexShrink: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderRadius: 12, overflow: 'hidden' },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    meta: { ...t.caption, color: c.muted },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    check: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: c.accent, borderColor: c.accent },
  }),
);
