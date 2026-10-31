import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryPicker } from '@/components/CategoryPicker';
import { formatAmountInput, Keypad } from '@/components/Keypad';
import { Button, IconButton, Segmented } from '@/components/ui';
import { getItems, getTransaction, saveManual } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { formatDay, fromLocalIso, isSameDay, toLocalIso } from '@/lib/dates';
import { toTiyn } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

function loadInitial(id?: number) {
  const tx = id ? getTransaction(id) : undefined;
  const item = id ? getItems(id)[0] : undefined;
  return {
    kind: tx?.kind ?? ('expense' as Kind),
    amount: tx ? String(tx.total / 100).replace('.', ',') : '',
    categoryId: item?.categoryId ?? null,
    note: tx?.note ?? '',
    occurredAt: tx?.occurredAt ?? toLocalIso(new Date()),
  };
}

export default function AddScreen() {
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const id = idParam ? Number(idParam) : undefined;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [init] = useState(() => loadInitial(id));
  const [kind, setKind] = useState<Kind>(init.kind);
  const [amount, setAmount] = useState(init.amount);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [note, setNote] = useState(init.note);
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [pickerRoot, setPickerRoot] = useState<number>();
  const [problem, setProblem] = useState<string>();

  const tiyn = amount ? toTiyn(amount.replace(',', '.')) : 0;
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const selectedRoot = categoryId != null ? cats.rootOf(categoryId)?.id : undefined;

  const [today] = useState(() => new Date());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const date = fromLocalIso(occurredAt);
  const setDay = (d: Date) => {
    const next = new Date(date);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    setOccurredAt(toLocalIso(next));
  };
  const shiftDay = (delta: number) => setDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta));

  const pickRoot = (rootId: number) => {
    setProblem(undefined);
    if (cats.children(rootId).length) setPickerRoot(rootId);
    else setCategoryId(rootId);
  };

  const save = () => {
    if (tiyn <= 0) return setProblem(t('add.needAmount'));
    if (!category || category.kind !== kind) return setProblem(t('add.needCategory'));
    saveManual({ kind, amount: tiyn, categoryId: category.id, note, occurredAt }, id);
    router.back();
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: id ? t('add.edit') : t('add.new') }} />
      <View style={s.top}>
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (category && category.kind !== k) setCategoryId(null);
          }}
          options={[
            { value: 'expense', label: t('tx.expense') },
            { value: 'income', label: t('tx.income') },
          ]}
        />
        <View style={s.amountRow}>
          <Text
            style={[s.amount, !amount && { color: c.faint }, kind === 'income' && amount ? { color: c.income } : null]}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {formatAmountInput(amount)}
          </Text>
          <Text style={s.currency}>₸</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.middle} keyboardShouldPersistTaps="handled">
        <View style={s.dateRow}>
          <DateChip label={t('add.today')} active={isSameDay(date, today)} onPress={() => setDay(today)} />
          <DateChip label={t('add.yesterday')} active={isSameDay(date, yesterday)} onPress={() => setDay(yesterday)} />
          <View style={s.dateShift}>
            <IconButton icon="chevronLeft" size={20} color={c.muted} onPress={() => shiftDay(-1)} />
            <Text style={s.dateText}>{formatDay(occurredAt)}</Text>
            <IconButton icon="chevronRight" size={20} color={c.muted} onPress={() => shiftDay(1)} />
          </View>
        </View>

        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={t('add.notePlaceholder')}
          placeholderTextColor={c.faint}
          style={s.note}
        />

        <View style={s.grid}>
          {cats.roots(kind).map((root) => {
            const active = selectedRoot === root.id;
            const label = active && categoryId !== root.id ? cats.name(categoryId) : cats.name(root.id);
            const icon = active ? cats.icon(categoryId) : root.icon;
            return (
              <Pressable
                key={root.id}
                onPress={() => pickRoot(root.id)}
                style={({ pressed }) => [s.tile, active && s.tileActive, pressed && { backgroundColor: c.pressed }]}>
                <Text style={s.tileIcon}>{icon}</Text>
                <Text style={[s.tileText, active && { color: c.text }]} numberOfLines={2}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 8 }]}>
        <Keypad
          value={amount}
          onChange={(v) => {
            setProblem(undefined);
            setAmount(v);
          }}
        />
        {problem && <Text style={s.problem}>{problem}</Text>}
        <Button title={t('common.save')} variant="primary" onPress={save} style={{ marginTop: 6 }} />
      </View>

      <CategoryPicker
        visible={pickerRoot !== undefined}
        kind={kind}
        initialRootId={pickerRoot}
        selectedId={categoryId}
        onPick={(cid) => {
          setCategoryId(cid);
          setPickerRoot(undefined);
        }}
        onClose={() => setPickerRoot(undefined)}
      />
    </View>
  );
}

function DateChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    top: { paddingHorizontal: 16, paddingTop: 8 },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', paddingVertical: 14, gap: 8 },
    amount: { color: c.text, fontSize: 48, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { color: c.muted, fontSize: 30, fontWeight: '500' },
    middle: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: {
      width: '23.4%',
      aspectRatio: 0.95,
      borderRadius: 16,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 4,
      gap: 4,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    tileActive: { borderColor: c.accent, backgroundColor: c.surfaceAlt },
    tileIcon: { fontSize: 24 },
    tileText: { color: c.muted, fontSize: 11, textAlign: 'center', lineHeight: 13 },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: c.surface },
    chipActive: { backgroundColor: c.text },
    chipText: { color: c.text, fontSize: 14, fontWeight: '500' },
    chipTextActive: { color: c.bg },
    dateShift: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    dateText: { color: c.text, fontSize: 14 },
    note: {
      backgroundColor: c.surface,
      color: c.text,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 15,
    },
    bottom: { paddingHorizontal: 12, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    problem: { color: c.danger, textAlign: 'center', fontSize: 14, marginTop: 4 },
  }),
);
