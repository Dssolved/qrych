import type { TFunction } from 'i18next';
import * as Haptics from 'expo-haptics';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, FlatList, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackupAlert } from '@/components/BackupAlert';
import { InboxCard } from '@/components/InboxCard';
import { TransferRow } from '@/components/TransferRow';
import { DayHeader } from '@/components/DayHeader';
import { CARD_BORDER, CONTENT_INSET, LIST_INSET } from '@/components/listLayout';
import { Icon } from '@/components/Icon';
import { RunningCorners } from '@/components/RunningCorners';
import { MonthSummary } from '@/components/MonthSummary';
import { PeriodSwap } from '@/components/PeriodSwap';
import { ReceiptTile, GroupTile } from '@/components/ReceiptIcon';
import { showsAsReceipt } from '@/db/schema';
import { Tap } from '@/components/Tap';
import { TxRow, useRowStyles } from '@/components/TxRow';
import { EmojiTile, IconButton, MonthSwitcher } from '@/components/ui';
import { checkPending, isStale, useChecking } from '@/db/receiptChecks';
import { MONTH_TABLES, monthView } from '@/db/monthCache';
import { useTablesVersion } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { countsInTotals } from '@/lib/counted';
import { monthKey, shiftMonth } from '@/lib/dates';
import type { DaySection, Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { direction } from '@/lib/motion';
import { devForget, devMark, devReport, perfMark, usePerfMount } from '@/lib/perf';
import { updateSettings, useAmountsHidden } from '@/lib/settings';
import { ISLAND_HEIGHT, islandSpace, TAB_BAR_IOS, useBannerLift, useIsland, useTabBannerFloor, useTabBottomSpace } from '@/lib/bannerSpace';
import { makeStyles, type Palette, usePalette } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

// the iOS tab bar floats over the bottom of the screen: this keeps the buttons above it (checked on iPhone)
const FABS_BOTTOM_IOS = TAB_BAR_IOS + 24;
/** With the system bar «+» and QR go this far down, out of sight under it. */
const FABS_AWAY = 220;
/** Scrolled this far one way (in small steps too), the buttons go or come back: a slow scroll counts as well. */
const FABS_SCROLL_RUN = 24;

export default function TransactionsScreen() {
  usePerfMount('app start → list', 'app');
  const insets = useSafeAreaInsets();
  // the bottom banners stand on this tab's bottom edge, over the tab bar
  const [floorRef, onFloorLayout] = useTabBannerFloor();
  // a banner at the bottom: «+» and QR step up over it while it shows, as over Material's snackbar
  const bannerLift = useBannerLift();
  const fabsY = useSharedValue(0);
  useEffect(() => {
    fabsY.set(withTiming(-bannerLift, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [bannerLift, fabsY]);
  // scrolling down the list «+» and QR go away, scrolling up brings them back (as in Telegram, wave 13). The
  // distance is summed while the direction holds, so a slow scroll counts as much as a flick
  const fabsGone = useSharedValue(0);
  const lastY = useRef(0);
  const run = useRef(0);
  const gone = useRef(false);
  // gone, they sit over the island: they must not catch its taps
  const [fabsOff, setFabsOff] = useState(false);
  const onListScroll = useCallback(
    (y: number) => {
      const d = y - lastY.current;
      lastY.current = y;
      if (d === 0) return;
      run.current = Math.sign(d) === Math.sign(run.current) ? run.current + d : d;
      const next = y < 40 ? false : run.current > FABS_SCROLL_RUN ? true : run.current < -FABS_SCROLL_RUN ? false : gone.current;
      if (next === gone.current) return;
      gone.current = next;
      setFabsOff(next);
      fabsGone.set(withTiming(next ? 1 : 0, { duration: 320, easing: Easing.inOut(Easing.cubic) }));
    },
    [fabsGone],
  );
  const island = useIsland();
  // with the island they sink into it: down to its middle, shrinking and fading on the way
  const fabsHeight = useSharedValue(0);
  const fabsAway = island ? 16 + ISLAND_HEIGHT / 2 : FABS_AWAY;
  const fabsLift = useAnimatedStyle(() => {
    const g = fabsGone.get();
    return {
      transform: [
        { translateY: fabsY.get() + g * (island ? fabsAway + fabsHeight.get() / 2 : fabsAway) },
        { scale: island ? 1 - 0.65 * g : 1 },
      ],
      opacity: 1 - g,
    };
  });
  const bottomSpace = useTabBottomSpace();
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
  const hidden = useAmountsHidden();

  const changeMonth = (delta: -1 | 1) => {
    devMark('month');
    setNav((n) => ({ month: shiftMonth(n.month, delta), dir: delta }));
  };
  const swipe = useMonthSwipe(changeMonth);
  const showMonth = (month: string) => {
    devMark('month');
    setNav((n) => (n.month === month ? n : { month, dir: direction(n.month, month) }));
  };

  // the app may stay open in memory past midnight of the 1st: when it comes back and the calendar month
  // has changed, the list follows if it showed the current month; a month the person scrolled to stays (L3)
  const today = useRef(monthKey(new Date()));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = monthKey(new Date());
      if (now === today.current) return;
      const was = today.current;
      today.current = now;
      setNav((n) => (n.month === was ? { month: now, dir: 1 } : n));
    });
    return () => sub.remove();
  }, []);


  const toggleHidden = () => {
    Haptics.selectionAsync();
    updateSettings({ hideAmounts: !hidden });
  };

  // the month's data comes from a cache; neighbours are prefetched once the current one is shown
  const version = useTablesVersion(MONTH_TABLES);
  const receiptLabel = t('list.receipt');
  // the month that finished entering renders the rest of its list
  const [settledMonth, setSettledMonth] = useState<string | null>(null);
  // the title switches when the new month starts to show, not when it is requested
  const [title, setTitle] = useState(() => ({ month: nav.month, dir: 0 as -1 | 0 | 1 }));

  useEffect(() => {
    devReport('month change → commit', 'month');
    // neighbours after the transition, so prefetching never competes with it
    const prefetch = setTimeout(() => {
      monthView(shiftMonth(shown.month, -1), cats, receiptLabel, version);
      monthView(shiftMonth(shown.month, 1), cats, receiptLabel, version);
    }, 400);
    return () => clearTimeout(prefetch);
  }, [shown.month, cats, receiptLabel, version]);

  const onRefresh = async () => {
    setRefreshing(true);
    // recent receipts only; older ones (up to two weeks) — «Перепроверить сейчас» in settings
    await checkPending({ minIntervalMs: 0 }).catch(() => {});
    setRefreshing(false);
  };

  return (
    <View ref={floorRef} onLayout={onFloorLayout} style={[s.screen, { paddingTop: insets.top + 4 }]} {...swipe}>
      <View>
        <MonthSwitcher
          month={title.month}
          dir={title.dir}
          onChange={showMonth}
        />
        {/* over the column of the rows' amounts, level with the month */}
        <View style={s.searchButton}>
          <IconButton icon="search" color={c.text} onPress={() => openScreen('/search')} label={t('search.open')} />
        </View>
      </View>
      {/* outside the month layers: it does not slide with the month */}
      <BackupAlert />
      <InboxCard />
      {/* the month on screen stays until the new one is laid out, then they swap with a slide + fade */}
      <PeriodSwap
        periodKey={shown.month}
        dir={shown.dir}
        style={s.fill}
        layerStyle={s.fill}
        onShown={(m) => {
          devReport('month change → shown', 'month');
          devForget('month');
          setTitle((prev) => ({ month: m, dir: direction(prev.month, m) }));
        }}
        onEntered={setSettledMonth}
        render={(m) => (
          <MonthLayer
            month={m}
            settled={settledMonth === m}
            version={version}
            receiptLabel={receiptLabel}
            checking={checking}
            hidden={hidden}
            onToggleHidden={toggleHidden}
            refreshing={refreshing}
            onRefresh={onRefresh}
            onScrollY={onListScroll}
            bottomSpace={bottomSpace}
          />
        )}
      />

      <Animated.View
        pointerEvents={fabsOff ? "none" : "box-none"}
        onLayout={(e) => fabsHeight.set(e.nativeEvent.layout.height)}
        style={[s.fabs, Platform.OS === 'ios' && { bottom: FABS_BOTTOM_IOS }, island && { bottom: islandSpace(insets.bottom) + 16 }, fabsLift]}>
        <Tap
          style={[s.fab, s.fabAdd]}
          scaleTo={0.9}
          onPress={() => {
            perfMark('add');
            openScreen('/add');
          }}
          accessibilityLabel={t('add.new')}>
          <Icon name="add" size={32} color={c.text} />
        </Tap>
        <Tap style={s.fab} scaleTo={0.9} onPress={() => openScreen('/scan')} accessibilityLabel={t('scan.hint')}>
          <Icon name="qr" size={32} color={c.onAccent} />
        </Tap>
      </Animated.View>
    </View>
  );
}

/**
 * One month: its summary and its list of days. Old and new months are separate layers while they
 * swap; memoized, so the switch itself (its state, the title) does not re-render the lists.
 */
const MonthLayer = memo(function MonthLayer({
  month,
  settled,
  version,
  receiptLabel,
  checking,
  hidden,
  onToggleHidden,
  refreshing,
  onRefresh,
  onScrollY,
  bottomSpace,
}: {
  month: string;
  /** finished entering: render the whole month, not only the first screen */
  settled: boolean;
  version: number;
  receiptLabel: string;
  checking: ReadonlySet<number>;
  hidden: boolean;
  onToggleHidden: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  /** the list's scroll offset, for hiding «+» and QR */
  onScrollY: (y: number) => void;
  /** extra room at the end: the island tab bar floats over the list */
  bottomSpace: number;
}) {
  const s = useStyles();
  const c = usePalette();
  const { t } = useTranslation();
  const cats = useCategories();
  const { expense, income, items, sticky } = useMemo(
    () => monthView(month, cats, receiptLabel, version),
    [month, cats, receiptLabel, version],
  );
  const extraData = useMemo(() => ({ checking, settled }), [checking, settled]);
  return (
    <>
      <MonthSummary expense={expense} income={income} hidden={hidden} onToggleHidden={onToggleHidden} />
      <FlatList
        data={items}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={(item) => item.key}
        // a day is two items: its header, pinned while the day scrolls (opaque, full width), and
        // its card, drawn whole so there are no seams between rows
        stickyHeaderIndices={sticky}
        // clipped subviews and sticky headers do not mix on Android: a pinned header can vanish
        removeClippedSubviews={false}
        // items are days (header + card, ~2–3 days a screen). The first mount is one screen, so the
        // month swaps in soon; once it is in, the window opens to the whole month (a month is
        // ≤ ~60 items), rendered in the background in batches, so a fling never outruns the
        // rendered rows (with a small window only the sticky headers kept up).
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
        onScroll={(e) => onScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={[s.listContent, bottomSpace > 0 && { paddingBottom: s.listContent.paddingBottom + bottomSpace }]}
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
    </>
  );
});

type Styles = ReturnType<typeof useStyles>;
type RowStyles = ReturnType<typeof useRowStyles>;
// TFunction, not ReturnType<typeof useTranslation>: that one grew too deep for TypeScript as the keys grew
type T = TFunction;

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
    const r = useRowStyles();
    const c = usePalette();
    const { t } = useTranslation();
    return (
      <View style={s.dayCard}>
        {day.data.map((tx) => (
          <TransactionRow key={tx.id} tx={tx} checking={checking.has(tx.id)} s={s} r={r} c={c} t={t} />
        ))}
      </View>
    );
  },
  (a, b) => a.day === b.day && a.day.data.every((tx) => a.checking.has(tx.id) === b.checking.has(tx.id)),
);

function TransactionRow({ tx, checking, s, r, c, t }: { tx: Row; checking: boolean; s: Styles; r: RowStyles; c: Palette; t: T }) {
  if (tx.kind === 'transfer') return <TransferRow tx={tx} s={r} />;
  return <OperationLine tx={tx} checking={checking} s={s} r={r} c={c} t={t} />;
}

function OperationLine({ tx, checking, s, r, c, t }: { tx: Row; checking: boolean; s: Styles; r: RowStyles; c: Palette; t: T }) {
  const pending = tx.status !== 'ok';
  // a receipt that loads while on screen fades into its new look; rows do not animate on first show
  const [initialStatus] = useState(tx.status);
  const subtitle = !pending
    ? // a balance's correction says so: it is not a purchase
      tx.source === 'adjust'
      ? [t('accounts.adjustRow'), tx.subtitle].filter(Boolean).join(' · ')
      : tx.subtitle
    : tx.status === 'error'
      ? // an OFD the app cannot ask yet: not a failure, the amount and time are kept
        tx.lastError?.startsWith('unsupportedHost') ? t('list.unsupported') : t('tx.errorTitle')
      : checking
        ? t('list.checking')
        : isStale(tx.occurredAt)
          ? t('list.stale')
          : t('list.waiting');
  const row = (
    <TxRow
      s={r}
      onPress={() => {
        perfMark('tx');
        openScreen(tx.source === 'group' ? `/group/${tx.id}` : `/transaction/${tx.id}`);
      }}
      tile={
        pending ? (
          <View style={s.pendingTile}>
            {checking ? (
              <RunningCorners size={20} color={c.muted} running />
            ) : (
              <Icon name={tx.status === 'pending' ? 'pending' : 'warning'} size={22} color={c.warning} />
            )}
          </View>
        ) : tx.source === 'group' ? (
          <GroupTile />
        ) : showsAsReceipt(tx) ? (
          <ReceiptTile colorKey={tx.colorKey} arrived={tx.arrival === 'ask'} />
        ) : (
          <EmojiTile emoji={tx.icon} colorKey={tx.colorKey} />
        )
      }
      title={tx.title}
      subtitle={subtitle}
      tags={tx.tags}
      subtitleColor={pending && !checking ? c.warning : undefined}
      // a pending receipt counts in the totals, so its amount looks like any other; only a failed one is muted
      // money given back for a purchase is a minus-expense: it reads as money in, "+", in green
      amount={formatMoney(tx.kind === 'income' ? tx.total : -tx.total, { sign: tx.kind === 'income' || tx.total < 0 })}
      amountColor={!countsInTotals(tx) ? c.muted : tx.kind === 'income' || tx.total < 0 ? c.income : c.expense}
    />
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
    fill: { flex: 1 },
    // the icon's own padding (8) sits outside the amounts' column
    searchButton: { position: 'absolute', right: CONTENT_INSET - 8, top: 0, bottom: 0, justifyContent: 'center' },
    listContent: { paddingTop: 8, paddingBottom: 160 },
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
    pendingTile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fabs: { position: 'absolute', right: 20, bottom: 24, alignItems: 'center', gap: 14 },
    fab: {
      backgroundColor: c.accent,
      width: 58,
      height: 58,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 6,
    },
    fabAdd: { backgroundColor: c.surfaceAlt },
  }),
);
