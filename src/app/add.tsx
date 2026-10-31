import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/CategoryPicker';
import { Button, IconButton, Segmented } from '@/components/ui';
import { getItems, getTransaction, saveManual } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { formatDateTime, fromLocalIso, toLocalIso } from '@/lib/dates';
import { toTiyn } from '@/lib/money';
import { colors } from '@/lib/theme';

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
  const cats = useCategories();
  const [init] = useState(() => loadInitial(id));
  const [kind, setKind] = useState<Kind>(init.kind);
  const [amount, setAmount] = useState(init.amount);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [note, setNote] = useState(init.note);
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [picking, setPicking] = useState(false);

  let tiyn = 0;
  try {
    tiyn = amount ? toTiyn(amount) : 0;
  } catch {}
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const valid = tiyn > 0 && category?.kind === kind;

  const shiftDay = (delta: number) => {
    const d = fromLocalIso(occurredAt);
    d.setDate(d.getDate() + delta);
    setOccurredAt(toLocalIso(d));
  };

  const save = () => {
    if (!valid) return;
    saveManual({ kind, amount: tiyn, categoryId: categoryId!, note, occurredAt }, id);
    router.back();
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Stack.Screen options={{ title: id ? 'Редактирование' : 'Новая операция' }} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (category && category.kind !== k) setCategoryId(null);
          }}
          options={[
            { value: 'expense', label: 'Расход', color: colors.expense },
            { value: 'income', label: 'Доход', color: colors.income },
          ]}
        />

        <View style={s.amountRow}>
          <TextInput
            value={amount}
            onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
            placeholder="0"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            autoFocus={!id}
            style={[s.amount, { color: kind === 'income' ? colors.income : colors.text }]}
          />
          <Text style={s.currency}>₸</Text>
        </View>

        <Field label="Категория" onPress={() => setPicking(true)}>
          <Text style={[s.value, !category && { color: colors.muted }]}>
            {category ? cats.label(category.id) : 'Выбрать'}
          </Text>
        </Field>

        <Field label="Дата">
          <View style={s.dateRow}>
            <IconButton label="‹" onPress={() => shiftDay(-1)} />
            <Text style={[s.value, { flex: 1, textAlign: 'center' }]}>{formatDateTime(occurredAt)}</Text>
            <IconButton label="›" onPress={() => shiftDay(1)} />
          </View>
        </Field>

        <Field label="Комментарий">
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Например: куртка, такси до аэропорта"
            placeholderTextColor={colors.muted}
            style={s.value}
          />
        </Field>

        <Button title="Сохранить" disabled={!valid} onPress={save} style={{ marginTop: 8 }} />
      </ScrollView>

      <CategoryPicker
        visible={picking}
        kind={kind}
        selectedId={categoryId}
        onPick={setCategoryId}
        onClose={() => setPicking(false)}
      />
    </KeyboardAvoidingView>
  );
}

function Field({ label, children, onPress }: { label: string; children: React.ReactNode; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.field, pressed && { opacity: 0.7 }]}>
      <Text style={s.label}>{label}</Text>
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  amount: { fontSize: 44, fontWeight: '800', minWidth: 80, textAlign: 'center' },
  currency: { color: colors.muted, fontSize: 32, marginLeft: 8 },
  field: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  label: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  value: { color: colors.text, fontSize: 16, paddingVertical: 2 },
  dateRow: { flexDirection: 'row', alignItems: 'center' },
});
