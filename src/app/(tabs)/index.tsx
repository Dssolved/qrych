import * as Haptics from 'expo-haptics';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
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
import { buildSections, type DaySection, type Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { direction, periodEnter } from '@/lib/motion';
import { perfMark, usePerfMount } from '@/lib/perf';
import { type DayCardVariant, updateSettings, useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';
import { useDayCard } from '@/lib/variants';
import { openScreen } from '@/lib/nav';

export default function TransactionsScreen() {
  usePerfMount('app start → list', 'app');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [nav, setNav] = useState(() => ({ month: monthKey(new Date()), dir: 0 as -1 | 0 | 1 }));
  // the new month is rendered in a deferred (interruptible) render and shown whole when ready:
  // its title, summary and list switch together, then slide in on the UI thread
  const shown = useDeferredValue(nav);
  const [refreshing, setRefreshing] = useState(false);
  const checking = useChecking();
  const { hideByTap } = useSettings();
  const hidden = useAmountsHidden();
  const dayCard = useDayCard();

  const changeMonth = (delta: -1 | 1) => setNav((n) => ({ month: shiftMonth(n.month, delta), dir: delta }));
  const swipe = useMonthSwipe(changeMonth);
  const extraData = useMemo(() => ({ checking, dayCard }), [checking, dayCard]);

  const toggleHidden = () => {
    Haptics.selectionAsync();
    updateSettings({ hideAmounts: !hidden });
  };

  const txs = useDbQuery(() => listMonthTransactions(shown.month), ['transactions'], shown.month);
  const sums = useDbQuery(() => listMonthItemSums(shown.month), ['transactions', 'items'], shown.month);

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
    <View style={[s.screen, { paddingTop: insets.top + 4 }]} {...swipe}>
      <MonthSwitcher
        month={shown.month}
        onChange={(m) => changeMonth(direction(shown.month, m) === 1 ? 1 : -1)}
        entering={periodEnter(shown.dir)}
      />
      {/* keyed by month: the new month starts from its top and enters with a short slide + fade */}
      <Animated.View key={shown.month} entering={periodEnter(shown.dir)} style={{ flex: 1 }}>
        <MonthSummary
          expense={expense}
          income={income}
          hidden={hidden}
          onToggleHidden={hideByTap ? toggleHidden : null}
        />
        <FlatList
          data={sections}
          keyExtractor={(day) => day.day}
          // a day is one item: its card is drawn whole, so no seams between rows
          initialNumToRender={6}
          windowSize={9}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={c.text}
              colors={[c.text]}
              progressBackgroundColor={c.pressed}
            />
          }
          contentContainerStyle={{ paddingBottom: 160 }}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{t('list.empty')}</Text>
              <Text style={s.emptyHint}>{t('list.emptyHint')}</Text>
            </View>
          }
          // rows also depend on these, not only on the day's data
          extraData={extraData}
          renderItem={({ item }) => <DayCard day={item} checking={checking} variant={dayCard} />}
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

/**
 * A day: header and its rows as one card. Variants (dev): inset — header on the background, rows
 * on a surface card; outline — header and rows inside a thin border, no fill; tone — header and
 * rows on a surfaceAlt fill. All differ from the month summary's surface card on purpose.
 */
function DayCard({ day, checking, variant }: { day: DaySection; checking: ReadonlySet<number>; variant: DayCardVariant }) {
  const s = useStyles();
  const header = <DayHeader day={day.day} expense={day.expense} income={day.income} style={variant === 'inset' && s.insetHeader} />;
  const rows = day.data.map((tx) => <TransactionRow key={tx.id} tx={tx} checking={checking.has(tx.id)} />);
  if (variant === 'inset') {
    return (
      <View style={s.day}>
        {header}
        <View style={[s.dayCard, s.insetCard]}>{rows}</View>
      </View>
    );
  }
  return (
    <View style={[s.day, s.dayCard, variant === 'outline' ? s.outlineCard : s.toneCard]}>
      {header}
      {rows}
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
        {formatMoney(tx.kind === 'income' ? tx.total : -tx.total, { sign: tx.kind === 'income' })}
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
    // days sit on the same 16-dp grid as the month summary
    day: { marginHorizontal: 16, marginTop: 14 },
    // overflow hidden: the rows' ripple stays inside the rounded corners
    dayCard: { borderRadius: 14, overflow: 'hidden', paddingBottom: 4 },
    insetHeader: { paddingTop: 0, paddingBottom: 8 },
    insetCard: { backgroundColor: c.surface, paddingTop: 4 },
    outlineCard: { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: c.border },
    toneCard: { backgroundColor: c.surfaceAlt },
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
