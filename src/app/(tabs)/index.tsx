import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayHeader } from '@/components/DayHeader';
import { Icon } from '@/components/Icon';
import { MonthSummary } from '@/components/MonthSummary';
import { ReceiptTile } from '@/components/ReceiptIcon';
import { Tap } from '@/components/Tap';
import { EmojiTile, MonthSwitcher } from '@/components/ui';
import { checkPending, isStale, useChecking } from '@/db/receiptChecks';
import { listMonthItemSums, listMonthTransactions } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { monthKey, shiftMonth } from '@/lib/dates';
import { buildSections, type Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { perfMark, usePerfMount } from '@/lib/perf';
import { updateSettings, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';
import { useVariants } from '@/lib/variants';
import { openScreen } from '@/lib/nav';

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
  const { hideAmounts: hidden } = useSettings();
  const variants = useVariants();
  const swipe = useMonthSwipe((delta) => setMonth((m) => shiftMonth(m, delta)));

  const toggleHidden = () => {
    Haptics.selectionAsync();
    updateSettings({ hideAmounts: !hidden });
  };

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
    <View style={[s.screen, { paddingTop: insets.top + 4 }]} {...swipe.handlers}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <Animated.View style={[{ flex: 1 }, swipe.follow]}>
      <MonthSummary
        expense={expense}
        income={income}
        hidden={hidden}
        onToggleHidden={toggleHidden}
        variant={variants.summary}
      />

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
          <DayHeader
            day={section.day}
            expense={section.expense}
            income={section.income}
            hidden={hidden}
            variant={variants.dayHeader}
          />
        )}
        renderItem={({ item }) => <TransactionRow tx={item} checking={checking.has(item.id)} hidden={hidden} />}
      />
      </Animated.View>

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

function TransactionRow({ tx, checking, hidden }: { tx: Row; checking: boolean; hidden: boolean }) {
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
      ) : tx.source === 'qr' ? (
        <ReceiptTile colorKey={tx.colorKey} />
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
        {formatMoney(tx.kind === 'income' ? tx.total : -tx.total, { sign: tx.kind === 'income', hidden })}
      </Text>
    </Tap>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 40, gap: 6 },
    emptyTitle: { ...t.headline, color: c.text },
    emptyHint: { ...t.subhead, color: c.muted, textAlign: 'center' },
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
