import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/CategoryPicker';
import { Button, Card } from '@/components/ui';
import {
  deleteTransaction,
  getItems,
  getTransaction,
  renameMerchant,
  resolveReceipt,
  setItemCategory,
  setTransactionCategory,
} from '@/db/repo';
import type { Item } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { formatDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { colors } from '@/lib/theme';

const NOTICES: Record<string, string> = {
  duplicate: 'Этот чек уже был добавлен раньше',
  pending: 'ОФД пока не отдаёт этот чек. Сумма сохранена, позиции подтянутся позже',
};

type PickerTarget = { type: 'item'; item: Item } | { type: 'all' };

export default function TransactionScreen() {
  const { id: idParam, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const id = Number(idParam);
  const cats = useCategories();
  const tx = useDbQuery(() => getTransaction(id), ['transactions'], id);
  const items = useDbQuery(() => getItems(id), ['items'], id);
  const [picker, setPicker] = useState<PickerTarget>();
  const [renaming, setRenaming] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (!tx) return null;

  const isReceipt = tx.source === 'qr';
  const uncategorized = items?.filter((i) => i.categoryId == null).length ?? 0;

  const retry = async () => {
    setRetrying(true);
    await resolveReceipt(id);
    setRetrying(false);
  };

  const remove = () =>
    Alert.alert('Удалить операцию?', undefined, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteTransaction(id);
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: isReceipt ? 'Чек' : tx.kind === 'income' ? 'Доход' : 'Расход' }} />
      <ScrollView contentContainerStyle={s.content}>
        {notice && NOTICES[notice] && <Text style={s.notice}>{NOTICES[notice]}</Text>}

        <Card>
          <Pressable disabled={!tx.storeBin} onPress={() => setRenaming(true)}>
            <Text style={s.store}>
              {tx.storeName ?? tx.note ?? 'Без названия'}
              {tx.storeBin ? '  ✎' : ''}
            </Text>
          </Pressable>
          {tx.storeAddress && <Text style={s.muted}>{tx.storeAddress}</Text>}
          <Text style={s.muted}>{formatDateTime(tx.occurredAt)}</Text>
          <Text style={[s.total, { color: tx.kind === 'income' ? colors.income : colors.text }]}>
            {formatMoney(tx.total)}
          </Text>
        </Card>

        {tx.status !== 'ok' && (
          <Card style={{ borderColor: colors.warning, borderWidth: 1 }}>
            <Text style={{ color: colors.warning, fontSize: 15 }}>
              {tx.status === 'pending' ? '⏳ Позиции ещё не загружены' : '⚠️ Чек не удалось загрузить'}
            </Text>
            {tx.lastError && <Text style={[s.muted, { marginTop: 6 }]}>{tx.lastError}</Text>}
            <Text style={[s.muted, { marginTop: 6 }]}>Попыток: {tx.attempts}</Text>
            <Button title={retrying ? 'Проверяю…' : 'Проверить снова'} disabled={retrying} onPress={retry} style={{ marginTop: 12 }} />
          </Card>
        )}
        {tx.status === 'ok' && tx.lastError && <Text style={s.warn}>⚠️ {tx.lastError}</Text>}

        {isReceipt && !!items?.length && (
          <View style={s.itemsHeader}>
            <Text style={s.section}>
              Позиции · {items.length}
              {uncategorized ? ` · без категории ${uncategorized}` : ''}
            </Text>
            <Pressable onPress={() => setPicker({ type: 'all' })} hitSlop={8}>
              <Text style={s.link}>Всё в одну категорию</Text>
            </Pressable>
          </View>
        )}

        {items?.map((it) => (
          <Pressable
            key={it.id}
            onPress={() => (isReceipt ? setPicker({ type: 'item', item: it }) : router.push({ pathname: '/add', params: { id } }))}
            style={({ pressed }) => [s.item, pressed && { backgroundColor: colors.cardPressed }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.itemName}>{it.name}</Text>
              {isReceipt && (
                <Text style={s.muted}>
                  {it.quantity !== 1 ? `${it.quantity} ${it.unit ?? ''} × ${formatMoney(it.price)}` : it.brand ?? ''}
                </Text>
              )}
              <Text style={[s.category, it.categoryId == null && { color: colors.warning }]}>
                {cats.label(it.categoryId)}
              </Text>
            </View>
            <Text style={s.itemSum}>{formatMoney(it.sum)}</Text>
          </Pressable>
        ))}

        <View style={{ gap: 10, marginTop: 12 }}>
          {!isReceipt && <Button title="Редактировать" variant="secondary" onPress={() => router.push({ pathname: '/add', params: { id } })} />}
          <Button title="Удалить" variant="danger" onPress={remove} />
        </View>
      </ScrollView>

      <CategoryPicker
        visible={!!picker}
        kind={tx.kind}
        title={picker?.type === 'item' ? picker.item.name : 'Категория для всего чека'}
        selectedId={picker?.type === 'item' ? picker.item.categoryId : null}
        onClose={() => setPicker(undefined)}
        onPick={(categoryId) =>
          picker?.type === 'item' ? setItemCategory(picker.item.id, categoryId) : setTransactionCategory(id, categoryId)
        }
      />

      {renaming && tx.storeBin && (
        <RenameDialog
          initial={tx.storeName ?? ''}
          onClose={() => setRenaming(false)}
          onSave={(name) => renameMerchant(tx.storeBin!, name)}
        />
      )}
    </>
  );
}

// Alert.prompt is iOS-only, so a tiny modal instead
function RenameDialog({ initial, onSave, onClose }: { initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.dialogBackdrop}>
        <Card style={{ width: '85%', gap: 12 }}>
          <Text style={s.store}>Название магазина</Text>
          <Text style={s.muted}>Применится ко всем чекам этого магазина</Text>
          <TextInput value={value} onChangeText={setValue} autoFocus style={s.input} selectTextOnFocus />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Отмена" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              title="Сохранить"
              onPress={() => {
                onSave(value);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  notice: { color: colors.warning, fontSize: 14, textAlign: 'center' },
  store: { color: colors.text, fontSize: 19, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, marginTop: 2 },
  total: { fontSize: 32, fontWeight: '800', marginTop: 10 },
  warn: { color: colors.warning, fontSize: 13 },
  itemsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  section: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 14 },
  item: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: 12,
  },
  itemName: { color: colors.text, fontSize: 15 },
  category: { color: colors.text, fontSize: 13, marginTop: 6, opacity: 0.85 },
  itemSum: { color: colors.text, fontSize: 15, fontWeight: '600' },
  dialogBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
});
