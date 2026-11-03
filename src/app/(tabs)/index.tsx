import * as Haptics from 'expo-haptics';
import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayHeader } from '@/components/DayHeader';
import { CARD_BORDER, LIST_INSET, ROW_PADDING } from '@/components/listLayout';
import { Icon } from '@/components/Icon';
import { MonthSummary } from '@/components/MonthSummary';
import { PeriodEnter } from '@/components/PeriodEnter';
import { ReceiptTile } from '@/components/ReceiptIcon';
import { Tap } from '@/components/Tap';
import { EmojiTile, MonthSwitcher } from '@/components/ui';
import { checkPending, isStale, useChecking } from '@/db/receiptChecks';
import { MONTH_TABLES, monthView } from '@/db/monthCache';
import { useTablesVersion } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { monthKey, shiftMonth } from '@/lib/dates';
import type { DaySection, Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { direction } from '@/lib/motion';
import { devForget, devMark, devReport, perfMark, usePerfMount } from '@/lib/perf';
import { updateSettings, useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, type Palette, usePalette } from '@/lib/theme';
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

  const changeMonth = (delta: -1 | 1) => {
    devMark('month');
    setNav((n) => ({ month: shiftMonth(n.month, delta), dir: delta }));
  };
  const swipe = useMonthSwipe(changeMonth);
  

  const toggleHidden = () => {
    Haptics.selectionAsync();
    updateSettings({ hideAmounts: !hidden });
  };

  // the month's data comes from a cache; neighbours are prefetched once the current one is shown
  const version = useTablesVersion(MONTH_TABLES);
  const receiptLabel = t('list.receipt');
  // the shown month has finished entering: render the rest of it
  const [settledMonth, setSettledMonth] = useState<string | null>(null);
  const settled = settledMonth === shown.month;
  const extraData = useMemo(() => ({ checking, settled }), [checking, settled]);
  const view = useMemo(() => monthView(shown.month, cats, receiptLabel, version), [shown.month, cats, receiptLabel, version]);
  const { expense, income, items, sticky } = view;

  useEffect(() => {
    // the new month is committed: log how long the change took, to the commit and to its frame
    devReport('month change → commit', 'month');
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        devReport('month change → frame', 'month');
        devForget('month');
      }),
    );
    // neighbours after the enter animation, so prefetching never competes with it
    const prefetch = setTimeout(() => {
      monthView(shiftMonth(shown.month, -1), cats, receiptLabel, version);
      monthView(shiftMonth(shown.month, 1), cats, receiptLabel, version);
    }, 300);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(prefetch);
    };
  }, [shown.month, cats, receiptLabel, version]);

  const onRefresh = async () => {
    setRefreshing(true);
    await checkPending({ minIntervalMs: 0, all: true }).catch(() => {});
    setRefreshing(false);
  };


  return (
    <View style={[s.screen, { paddingTop: insets.top + 4 }]} {...swipe}>
      <MonthSwitcher
        month={shown.month}
        onChange={(m) => changeMonth(direction(shown.month, m) === 1 ? 1 : -1)}
        dir={shown.dir}
      />
      {/* keyed by month: the new month starts from its top and enters with a short slide + fade */}
      <PeriodEnter
        key={shown.month}
        dir={shown.dir}
        style={{ flex: 1 }}
        onEntered={() => setSettledMonth(shown.month)}>
        <MonthSummary
          expense={expense}
          income={income}
          hidden={hidden}
          onToggleHidden={hideByTap ? toggleHidden : null}
        />
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          // a day is two items: its header, pinned while the day scrolls (opaque, full width), and
          // its card, drawn whole so there are no seams between rows
          stickyHeaderIndices={sticky}
          // clipped subviews and sticky headers do not mix on Android: a pinned header can vanish
          removeClippedSubviews={false}
          // items are days (header + card, ~2–3 days a screen). The first mount is one screen, so the
          // enter animation starts soon; once it is over the window opens to the whole month (a
          // month is ≤ ~60 items), rendered in the background in batches, so a fling never outruns
          // the rendered rows (with a small window only the sticky headers kept up).
          initialNumToRender={6}
          maxToRenderPerBatch={10}
          windowSize={settled ? 101 : 1}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={c.text}
              colors={[c.text]}
              progressBackgroundColor={c.pressed}
            />
          }
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 160 }}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{t('list.empty')}</Text>
              <Text style={s.emptyHint}>{t('list.emptyHint')}</Text>
            </View>
          }
          // rows also depend on which receipts are being checked; settled re-runs the window
          extraData={extraData}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <DayHeader day={item.day.day} expense={item.day.expense} income={item.day.income} />
            ) : (
              <DayCard day={item.day} checking={checking} />
            )
          }
        />
      </PeriodEnter>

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

type Styles = ReturnType<typeof useStyles>;
type T = ReturnType<typeof useTranslation>['t'];

/**
 * A day's rows in one card with a thin border, below its sticky header. One view per day, so the
 * card has no seams between rows; the overflow clip keeps the rows' ripple inside the corners.
 * Memoized: it re-renders only when its day changes or one of its receipts starts / stops being
 * checked (the checking set changes for the whole list). Rows get styles, palette and t from here
 * instead of subscribing to them one by one.
 */
const DayCard = memo(
  function DayCard({ day, checking }: { day: DaySection; checking: ReadonlySet<number> }) {
    const s = useStyles();
    const c = usePalette();
    const { t } = useTranslation();
    return (
      <View style={s.dayCard}>
        {day.data.map((tx) => (
          <TransactionRow key={tx.id} tx={tx} checking={checking.has(tx.id)} s={s} c={c} t={t} />
        ))}
      </View>
    );
  },
  (a, b) => a.day === b.day && a.day.data.every((tx) => a.checking.has(tx.id) === b.checking.has(tx.id)),
);

function TransactionRow({ tx, checking, s, c, t }: { tx: Row; checking: boolean; s: Styles; c: Palette; t: T }) {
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
  const row = (
    <Tap
      onPress={() => {
        perfMark('tx');
        openScreen(`/transaction/${tx.id}`);
      }}
      highlight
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
      <View style={s.rowText}>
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
  );
  // only a row whose status changed on screen gets the animated wrapper
  return tx.status === initialStatus ? row : (
    <Animated.View key={tx.status} entering={FadeIn.duration(350)}>
      {row}
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 40, gap: 6 },
    emptyTitle: { ...t.headline, color: c.text },
    emptyHint: { ...t.subhead, color: c.muted, textAlign: 'center' },
    // the cards sit on the summary's grid; the gap to the next day's header is below the card
    dayCard: {
      marginHorizontal: LIST_INSET,
      marginBottom: 8,
      borderRadius: 14,
      borderWidth: CARD_BORDER,
      borderColor: c.border,
      overflow: 'hidden',
      paddingVertical: 4,
    },
    row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: ROW_PADDING, paddingVertical: 8, gap: 12 },
    pendingTile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: { flex: 1 },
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
