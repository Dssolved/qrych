import * as Haptics from 'expo-haptics';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DAY_CARD_RADIUS, DayHeader } from '@/components/DayHeader';
import { Icon } from '@/components/Icon';
import { MonthSummary } from '@/components/MonthSummary';
import { ReceiptTile } from '@/components/ReceiptIcon';
import { Tap } from '@/components/Tap';
import { EmojiTile, MonthSwitcher } from '@/components/ui';
import { checkPending, isStale, useChecking } from '@/db/receiptChecks';
import { listMonthItemSums, listMonthTransactions } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useMoney } from '@/hooks/useMoney';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { monthKey, shiftMonth } from '@/lib/dates';
import { buildSections, type DaySection, type Row } from '@/lib/listSections';
import { perfMark, usePerfMount } from '@/lib/perf';
import { updateSettings, useAmountsHidden, useSettings } from '@/lib/settings';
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
  // the month switcher answers at once; the queries and the list follow in a deferred render
  const shownMonth = useDeferredValue(month);
  const [refreshing, setRefreshing] = useState(false);
  const checking = useChecking();
  const { hideByTap } = useSettings();
  const hidden = useAmountsHidden();
  const variants = useVariants();
  const list = useRef<SectionList<Row, DaySection>>(null);

  const changeMonth = (delta: -1 | 1) => {
    // a new month starts from its top, not from where the previous one was scrolled
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
    setMonth((m) => shiftMonth(m, delta));
  };
  const swipe = useMonthSwipe(changeMonth);

  const toggleHidden = () => {
    Haptics.selectionAsync();
    updateSettings({ hideAmounts: !hidden });
  };

  const txs = useDbQuery(() => listMonthTransactions(shownMonth), ['transactions'], shownMonth);
  const sums = useDbQuery(() => listMonthItemSums(shownMonth), ['transactions', 'items'], shownMonth);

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
      <MonthSwitcher month={month} onChange={(m) => changeMonth(m > month ? 1 : -1)} />
      <MonthSummary
        expense={expense}
        income={income}
        hidden={hidden}
        onToggleHidden={hideByTap ? toggleHidden : null}
        variant={variants.summary}
      />

      <SectionList
        ref={list}
        sections={sections}
        // fewer rows rendered ahead: a month change re-creates every row
        initialNumToRender={12}
        windowSize={11}
        keyExtractor={(tx) => String(tx.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.accent]} />}
        contentContainerStyle={{ paddingBottom: 160 }}
        stickySectionHeadersEnabled={variants.dayGroup === 'sticky'}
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
            first={section.day === sections[0]?.day}
            variant={variants.dayHeader}
            group={variants.dayGroup}
          />
        )}
        renderItem={({ item, index, section }) => {
          const row = <TransactionRow tx={item} checking={checking.has(item.id)} />;
          if (variants.dayGroup !== 'card') return row;
          // card: the rows continue the header's surface; the last one rounds it off and clips its ripple
          return <View style={[s.dayCard, index === section.data.length - 1 && s.dayCardEnd]}>{row}</View>;
        }}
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
  const money = useMoney();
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
        {money(tx.kind === 'income' ? tx.total : -tx.total, { sign: tx.kind === 'income' })}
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
    dayCard: { marginHorizontal: 12, backgroundColor: c.surface, overflow: 'hidden' },
    dayCardEnd: { borderBottomLeftRadius: DAY_CARD_RADIUS, borderBottomRightRadius: DAY_CARD_RADIUS, paddingBottom: 6 },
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
