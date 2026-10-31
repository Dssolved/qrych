import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthSwitcher } from '@/components/ui';
import { listMonthItemSums, listMonthTransactions, retryPendingReceipts } from '@/db/repo';
import type { Transaction } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { type CategoryIndex, useCategories } from '@/hooks/useCategories';
import { formatDay, monthKey } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { colors } from '@/lib/theme';

type Row = Transaction & { icon: string; subtitle: string };

export default function TransactionsScreen() {
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [refreshing, setRefreshing] = useState(false);

  const txs = useDbQuery(() => listMonthTransactions(month), ['transactions'], month);
  const sums = useDbQuery(() => listMonthItemSums(month), ['transactions', 'items'], month);

  useFocusEffect(
    useCallback(() => {
      retryPendingReceipts().catch(() => {});
    }, []),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await retryPendingReceipts(0).catch(() => {});
    setRefreshing(false);
  };

  const { sections, expense, income } = useMemo(
    () => buildSections(txs ?? [], sums ?? [], cats),
    [txs, sums, cats],
  );

  return (
    <View style={[s.screen, { paddingTop: insets.top + 8 }]}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <View style={s.summary}>
        <Summary label="Расходы" value={formatMoney(expense)} color={colors.expense} />
        <Summary label="Доходы" value={formatMoney(income)} color={colors.income} />
        <Summary label="Итого" value={formatMoney(income - expense, { sign: true })} color={colors.text} />
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(t) => String(t.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingBottom: 140 }}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          <Text style={s.empty}>Пока пусто. Отсканируй чек или добавь операцию вручную.</Text>
        }
        renderSectionHeader={({ section }) => (
          <View style={s.dayHeader}>
            <Text style={s.dayTitle}>{section.title}</Text>
            {section.dayExpense > 0 && <Text style={s.dayTotal}>{formatMoney(-section.dayExpense)}</Text>}
          </View>
        )}
        renderItem={({ item }) => <TransactionRow tx={item} />}
      />

      <View style={[s.fabs, { bottom: 24 }]}>
        <Pressable style={[s.fab, s.fabSmall]} onPress={() => router.push('/add')}>
          <Text style={s.fabSmallText}>＋</Text>
        </Pressable>
        <Pressable style={s.fab} onPress={() => router.push('/scan')}>
          <Text style={s.fabText}>Скан</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Summary({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={[s.summaryValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function TransactionRow({ tx }: { tx: Row }) {
  const amountColor = tx.status !== 'ok' ? colors.warning : tx.kind === 'income' ? colors.income : colors.text;
  return (
    <Pressable
      onPress={() => router.push(`/transaction/${tx.id}`)}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.card }]}>
      <Text style={s.rowIcon}>{tx.icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {tx.storeName ?? tx.note ?? 'Операция'}
        </Text>
        <Text style={[s.rowSub, tx.status !== 'ok' && { color: colors.warning }]} numberOfLines={1}>
          {tx.subtitle}
        </Text>
      </View>
      <Text style={[s.rowAmount, { color: amountColor }]}>
        {formatMoney(tx.kind === 'income' ? tx.total : -tx.total)}
      </Text>
    </Pressable>
  );
}

type ItemSum = ReturnType<typeof listMonthItemSums>[number];

function buildSections(txs: Transaction[], sums: ItemSum[], cats: CategoryIndex) {
  const perTx = new Map<number, Map<number | null, number>>();
  for (const it of sums) {
    const m = perTx.get(it.transactionId) ?? new Map();
    m.set(it.categoryId, (m.get(it.categoryId) ?? 0) + it.sum);
    perTx.set(it.transactionId, m);
  }

  let expense = 0;
  let income = 0;
  const byDay = new Map<string, { title: string; dayExpense: number; data: Row[] }>();

  for (const tx of txs) {
    const day = tx.occurredAt.slice(0, 10);
    const section = byDay.get(day) ?? { title: formatDay(tx.occurredAt), dayExpense: 0, data: [] };
    byDay.set(day, section);

    let icon = '🧾';
    let subtitle: string;
    if (tx.status === 'pending') subtitle = '⏳ Ждём данные от ОФД';
    else if (tx.status === 'error') subtitle = `⚠️ ${tx.lastError ?? 'Ошибка'}`;
    else {
      const ranked = [...(perTx.get(tx.id) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]);
      const top = ranked[0]?.[0];
      const topCat = top != null ? cats.byId.get(top) : undefined;
      if (topCat) icon = topCat.icon;
      subtitle = ranked.length
        ? ranked
            .slice(0, 3)
            .map(([id]) => (id != null ? (cats.byId.get(id)?.name ?? '?') : 'Без категории'))
            .join(', ') + (ranked.length > 3 ? ` +${ranked.length - 3}` : '')
        : '';
      if (tx.kind === 'income') income += tx.total;
      else {
        expense += tx.total;
        section.dayExpense += tx.total;
      }
    }
    section.data.push({ ...tx, icon, subtitle });
  }

  return { sections: [...byDay.values()], expense, income };
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  summary: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderRadius: 14,
  },
  summaryLabel: { color: colors.muted, fontSize: 13 },
  summaryValue: { fontSize: 16, fontWeight: '700', marginTop: 2, paddingHorizontal: 4 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 60, paddingHorizontal: 40, fontSize: 15 },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 6,
  },
  dayTitle: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  dayTotal: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  rowIcon: { fontSize: 26, width: 36, textAlign: 'center' },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: '500' },
  rowSub: { color: colors.muted, fontSize: 13, marginTop: 2 },
  rowAmount: { fontSize: 16, fontWeight: '600' },
  fabs: { position: 'absolute', right: 20, alignItems: 'center', gap: 12 },
  fab: {
    backgroundColor: colors.accent,
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  fabText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  fabSmall: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.cardPressed },
  fabSmallText: { color: colors.text, fontSize: 24 },
});
