import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { EmojiTile, MonthSwitcher } from '@/components/ui';
import { checkPending, isStale, useChecking } from '@/db/receiptChecks';
import { listMonthItemSums, listMonthTransactions } from '@/db/repo';
import type { Transaction } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { type CategoryIndex, useCategories } from '@/hooks/useCategories';
import { formatDay, monthKey } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { perfMark, usePerfMount } from '@/lib/perf';
import { makeStyles, usePalette } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

type Row = Transaction & { icon: string; colorKey: string | null; title: string; subtitle: string };

export default function TransactionsScreen() {
  usePerfMount('app start → list', 'app');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [refreshing, setRefreshing] = useState(false);
  const checking = useChecking();

  const txs = useDbQuery(() => listMonthTransactions(month), ['transactions'], month);
  const sums = useDbQuery(() => listMonthItemSums(month), ['transactions', 'items'], month);

  const onRefresh = async () => {
    setRefreshing(true);
    await checkPending({ minIntervalMs: 0, all: true }).catch(() => {});
    setRefreshing(false);
  };

  const { sections, expense, income } = useMemo(
    () => buildSections(txs, sums, cats, t('list.receipt')),
    [txs, sums, cats, t],
  );

  return (
    <View style={[s.screen, { paddingTop: insets.top + 4 }]}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <View style={s.summary}>
        <Text style={s.summaryLabel}>{t('summary.expenses')}</Text>
        <Text style={[s.summaryValue, expense > 0 && { color: c.expense }]} numberOfLines={1} adjustsFontSizeToFit>
          {formatMoney(expense)}
        </Text>
        <View style={s.summaryRow}>
          <Text style={s.summaryMinor}>
            {t('summary.income')} <Text style={{ color: c.income }}>{formatMoney(income)}</Text>
          </Text>
          <Text style={s.summaryMinor}>
            {t('summary.balance')} <Text style={{ color: c.text }}>{formatMoney(income - expense, { sign: true })}</Text>
          </Text>
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(tx) => String(tx.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.accent]} />}
        contentContainerStyle={{ paddingBottom: 160 }}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{t('list.empty')}</Text>
            <Text style={s.emptyHint}>{t('list.emptyHint')}</Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={s.dayHeader}>
            <Text style={s.dayTitle}>{section.title}</Text>
            {section.dayExpense > 0 && <Text style={s.dayTotal}>{formatMoney(-section.dayExpense)}</Text>}
          </View>
        )}
        renderItem={({ item }) => <TransactionRow tx={item} checking={checking.has(item.id)} />}
      />

      <View style={s.fabs}>
        <Tap
          style={s.fabSmall}
          scaleTo={0.9}
          onPress={() => {
            perfMark('add');
            openScreen('/add');
          }}
          accessibilityLabel={t('add.new')}>
          <Icon name="add" size={28} color={c.text} />
        </Tap>
        <Tap style={s.fab} scaleTo={0.9} onPress={() => openScreen('/scan')} accessibilityLabel={t('scan.hint')}>
          <Icon name="qr" size={32} color={c.onAccent} />
        </Tap>
      </View>
    </View>
  );
}

function TransactionRow({ tx, checking }: { tx: Row; checking: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const { t } = useTranslation();
  const pending = tx.status !== 'ok';
  // a receipt that loads while on screen fades into its new look; rows do not animate on first show
  const [initialStatus] = useState(tx.status);
  const subtitle = !pending
    ? tx.subtitle
    : tx.status === 'error'
      ? t('tx.errorTitle')
      : checking
        ? t('list.checking')
        : isStale(tx.occurredAt)
          ? t('list.stale')
          : t('list.waiting');
  return (
    <Animated.View key={tx.status} entering={tx.status !== initialStatus ? FadeIn.duration(350) : undefined}>
    <Tap
      onPress={() => {
        perfMark('tx');
        openScreen(`/transaction/${tx.id}`);
      }}
      highlight
      scaleTo={0.99}
      style={s.row}>
      {pending ? (
        <View style={s.pendingTile}>
          {checking ? (
            <ActivityIndicator size="small" color={c.muted} />
          ) : (
            <Icon name={tx.status === 'pending' ? 'pending' : 'warning'} size={22} color={c.warning} />
          )}
        </View>
      ) : (
        <EmojiTile emoji={tx.icon} colorKey={tx.colorKey} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {tx.title}
        </Text>
        {!!subtitle && (
          <Text style={[s.rowSub, pending && !checking && { color: c.warning }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {/* a pending receipt counts in the totals, so its amount looks like any other; only a failed one is muted */}
      <Text style={[s.rowAmount, { color: tx.status === 'error' ? c.muted : tx.kind === 'income' ? c.income : c.expense }]}>
        {formatMoney(tx.kind === 'income' ? tx.total : -tx.total, { sign: tx.kind === 'income' })}
      </Text>
    </Tap>
    </Animated.View>
  );
}

type ItemSum = ReturnType<typeof listMonthItemSums>[number];

function buildSections(txs: Transaction[], sums: ItemSum[], cats: CategoryIndex, receiptLabel: string) {
  const perTx = new Map<number, Map<number | null, number>>();
  for (const it of sums) {
    const m = perTx.get(it.transactionId) ?? new Map<number | null, number>();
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

    const ranked = [...(perTx.get(tx.id) ?? new Map<number | null, number>()).entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked[0]?.[0];
    const names = ranked.map(([id]) => cats.fullName(id));
    const categoriesLine = names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '');

    let title: string;
    let subtitle: string;
    if (tx.source === 'qr') {
      // the store is known only once OFD gives the receipt; the row shows the waiting state until then
      title = tx.storeName ?? receiptLabel;
      subtitle = tx.status === 'ok' ? categoriesLine : '';
    } else {
      // manual: the store if given, else what was bought (the categories of a split purchase); the note is the detail
      const what = names.length > 1 ? categoriesLine : top !== undefined ? cats.fullName(top) : '';
      title = tx.storeName ?? (what || (tx.note ?? ''));
      subtitle = tx.storeName ? [what, tx.note].filter(Boolean).join(' · ') : (tx.note ?? '');
    }

    // a receipt OFD has not given yet already has its total from the QR
    if (tx.status === 'ok' || tx.status === 'pending') {
      if (tx.kind === 'income') income += tx.total;
      else {
        expense += tx.total;
        section.dayExpense += tx.total;
      }
    }
    section.data.push({ ...tx, icon: cats.icon(top), colorKey: cats.colorKey(top), title, subtitle });
  }

  return { sections: [...byDay.values()], expense, income };
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    summary: { marginHorizontal: 16, marginTop: 8, padding: 16, backgroundColor: c.surface, borderRadius: 20 },
    summaryLabel: { ...t.subhead, color: c.muted },
    summaryValue: { ...t.display, color: c.text, marginTop: 2, fontVariant: ['tabular-nums'] },
    summaryRow: { flexDirection: 'row', gap: 20, marginTop: 8 },
    summaryMinor: { ...t.subhead, color: c.muted },
    empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 40, gap: 6 },
    emptyTitle: { ...t.headline, color: c.text },
    emptyHint: { ...t.subhead, color: c.muted, textAlign: 'center' },
    dayHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 6,
    },
    dayTitle: { ...t.footnote, fontWeight: '600', color: c.muted },
    dayTotal: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
    pendingTile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowTitle: { ...t.body, fontWeight: '500', color: c.text },
    rowSub: { ...t.footnote, color: c.muted, marginTop: 2 },
    rowAmount: { ...t.body, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    fabs: { position: 'absolute', right: 20, bottom: 24, alignItems: 'center', gap: 14 },
    fab: {
      backgroundColor: c.accent,
      width: 64,
      height: 64,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 6,
    },
    fabSmall: {
      backgroundColor: c.surfaceAlt,
      width: 48,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 3,
    },
  }),
);
