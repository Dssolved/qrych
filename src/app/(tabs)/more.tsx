import Constants from 'expo-constants';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card } from '@/components/ui';
import { clearAllData, exportBackup, retryPendingReceipts } from '@/db/repo';
import { colors } from '@/lib/theme';

export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Ошибка', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmClear = () =>
    Alert.alert('Удалить все операции?', 'Это нельзя отменить. Если данные нужны, сначала сделай бэкап.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Точно?', undefined, [
            { text: 'Нет', style: 'cancel' },
            { text: 'Да, удалить всё', style: 'destructive', onPress: clearAllData },
          ]),
      },
    ]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 12 }}>
      <Text style={s.title}>Кьюарыч</Text>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>Бэкап</Text>
        <Text style={s.muted}>
          Все данные хранятся только на телефоне. Время от времени сохраняй бэкап в Google Drive или Telegram.
        </Text>
        <Button title="Экспортировать JSON" disabled={busy} onPress={() => run(exportBackup)} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>Чеки</Text>
        <Text style={s.muted}>Ожидающие чеки перепроверяются автоматически при открытии приложения.</Text>
        <Button title="Перепроверить сейчас" variant="secondary" disabled={busy} onPress={() => run(() => retryPendingReceipts(0))} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>Данные</Text>
        <Text style={s.muted}>
          Удалит все операции, чеки, запомненные категории товаров и названия магазинов. Сами категории останутся.
        </Text>
        <Button title="Удалить все операции" variant="danger" disabled={busy} onPress={confirmClear} />
      </Card>

      <Text style={[s.muted, { textAlign: 'center' }]}>Версия {Constants.expoConfig?.version}</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginBottom: 4 },
  h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14 },
});
