import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { CategoryPanel } from '@/components/entry/CategoryPanel';
import { HeroAmount } from '@/components/entry/HeroAmount';
import { Icon } from '@/components/Icon';
import { Keypad } from '@/components/Keypad';
import { Problem } from '@/components/Problem';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { getItems, getTransaction, isByHandReceipt, type ReceiptLine, saveReceiptByHand } from '@/db/repo';
import { useCategories } from '@/hooks/useCategories';
import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { useLocale } from '@/i18n';
import { evaluate, formatExpression, toExpression } from '@/lib/calc';
import { formatDateTime } from '@/lib/dates';
import { formatMoney, toTiyn } from '@/lib/money';
import { parseQrUrl } from '@/lib/ofd';
import { makeStyles, usePalette } from '@/lib/theme';

type Line = ReceiptLine & { key: number };
/**
 * A part being entered: its amount, then its category. `key` — an existing line being changed; `rest` — what is left,
 * straight to the category (back from there is back to the list).
 */
type Entry = { key?: number; step: 'amount' | 'category'; expr: string; categoryId: number | null; rest?: boolean };

const amountOf = (expr: string) => {
  const v = evaluate(expr);
  return v != null ? toTiyn(v) : 0;
};

/** What the receipt has to be laid out into: the sum in its QR (an older entry by hand may have changed the total). */
function receiptTotal(qrUrl: string | null, total: number) {
  try {
    return qrUrl ? parseQrUrl(qrUrl).total : total;
  } catch {
    return total;
  }
}

/**
 * A receipt OFD does not give, laid out by hand (wave 15): its sum, from the QR, into lines of a category and a sum
 * each. A part is typed and put into a category; what is left goes into one with a single tap. Save once nothing is
 * left; a line can never take more than is left. The lines stay inside the receipt; if OFD gives it later, the user
 * is asked whether its items replace them.
 */
export default function ReceiptSplitScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const { t } = useTranslation();
  const loc = useLocale();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();

  const [start] = useState(() => {
    const tx = getTransaction(id);
    const lines: Line[] =
      tx && isByHandReceipt(tx)
        ? getItems(id)
            .filter((it) => it.categoryId != null)
            .map((it, i) => ({ key: i + 1, categoryId: it.categoryId!, amount: it.sum }))
        : [];
    return { tx, lines, total: tx ? receiptTotal(tx.qrUrl, tx.total) : 0 };
  });
  const { tx, total } = start;
  const [lines, setLines] = useState<Line[]>(start.lines);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [problem, setProblem] = useState<string>();
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);

  const laid = lines.reduce((sum, l) => sum + l.amount, 0);
  const rest = total - laid;
  const dirty = JSON.stringify(lines.map(({ categoryId, amount }) => [categoryId, amount])) !== JSON.stringify(start.lines.map(({ categoryId, amount }) => [categoryId, amount]));
  // what the part being entered may take: what is left, plus its own sum when a line is changed
  const room = rest + (entry?.key != null ? (lines.find((l) => l.key === entry.key)?.amount ?? 0) : 0);

  const startPart = () => {
    setProblem(undefined);
    setEntry({ step: 'amount', expr: '', categoryId: null });
  };
  const startRest = () => {
    setProblem(undefined);
    setOpenRoot(null);
    setEntry({ step: 'category', expr: toExpression(rest / 100), categoryId: null, rest: true });
  };
  const editLine = (line: Line) => {
    setProblem(undefined);
    setEntry({ key: line.key, step: 'amount', expr: toExpression(line.amount / 100), categoryId: line.categoryId });
  };
  const removeLine = (key: number) => setLines((ls) => ls.filter((l) => l.key !== key));

  const enterAmount = () => {
    if (!entry) return;
    const amount = amountOf(entry.expr);
    if (amount <= 0) return setProblem(t('add.needAmount'));
    if (amount > room) return setProblem(t('split.tooMuch', { amount: formatMoney(room) }));
    setProblem(undefined);
    setOpenRoot(null);
    setEntry({ ...entry, step: 'category' });
  };

  const pick = (categoryId: number) => {
    if (!entry) return;
    const amount = amountOf(entry.expr);
    setLines((ls) => {
      const others = ls.filter((l) => l.key !== entry.key);
      // the same category twice is one line: the sums add up
      const same = others.find((l) => l.categoryId === categoryId);
      if (same) return others.map((l) => (l === same ? { ...l, amount: l.amount + amount } : l));
      const key = entry.key ?? Math.max(0, ...ls.map((l) => l.key)) + 1;
      const line = { key, categoryId, amount };
      return entry.key != null ? ls.map((l) => (l.key === entry.key ? line : l)) : [...ls, line];
    });
    Haptics.selectionAsync();
    setEntry(null);
  };

  const save = () => {
    if (rest !== 0 || lines.length === 0) return;
    saveReceiptByHand(
      id,
      lines.map(({ categoryId, amount }) => ({ categoryId, amount })),
    );
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  /** One step back: from the category to the amount, from a part to the list; false — leave the screen. */
  const stepBack = () => {
    if (!entry) return false;
    setProblem(undefined);
    if (entry.step === 'category' && openRoot != null) setOpenRoot(null);
    else if (entry.step === 'category' && !entry.rest) setEntry({ ...entry, step: 'amount' });
    else setEntry(null);
    return true;
  };
  const goBack = () => {
    if (stepBack()) return;
    if (dirty) return setLeaveAsk(true);
    router.back();
  };
  const edgeSwipe = useEdgeSwipeBack(goBack);
  const onSystemBack = useEffectEvent(() => {
    if (stepBack()) return true;
    if (!dirty) return false;
    setLeaveAsk(true);
    return true;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onSystemBack());
    return () => sub.remove();
  }, []);

  if (!tx) return null;
  const entryAmount = entry ? amountOf(entry.expr) : 0;

  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      <View style={[s.header, { paddingTop: Platform.OS === 'ios' ? 8 : insets.top }]}>
        <IconButton icon="chevronLeft" color={c.text} onPress={goBack} label={t('common.back')} />
        <Text style={s.headerTitle} numberOfLines={1}>
          {t('split.title')}
        </Text>
        <View style={s.headerGap} />
      </View>

      {entry ? (
        // a part: its amount big in the middle, as in manual entry; how much is left under it
        <View style={[s.main, s.center]}>
          <HeroAmount
            text={entry.step === 'amount' ? formatExpression(entry.expr) : formatMoney(entryAmount, { currency: false })}
            empty={entry.step === 'amount' && !entry.expr}
            onPress={entry.step === 'category' ? () => setEntry({ ...entry, step: 'amount', rest: false }) : undefined}
            onRowLayout={() => {}}
          />
          <Text style={s.of}>{t('split.of', { amount: formatMoney(room) })}</Text>
        </View>
      ) : (
        <ScrollView style={s.main} contentContainerStyle={s.list}>
          <Text style={s.receipt}>
            {formatMoney(total)} · {formatDateTime(tx.occurredAt, loc)}
          </Text>
          {lines.length > 0 && (
            <Card style={s.lines}>
              {lines.map((line, i) => (
                <Animated.View key={line.key} entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(200)}>
                  <Tap onPress={() => editLine(line)} style={[s.line, i > 0 && s.lineBorder]}>
                    <EmojiTile emoji={cats.icon(line.categoryId)} colorKey={cats.colorKey(line.categoryId)} size={36} />
                    <Text style={s.lineName} numberOfLines={1}>
                      {cats.fullName(line.categoryId)}
                    </Text>
                    <Text style={s.lineSum}>{formatMoney(line.amount)}</Text>
                    <IconButton icon="close" size={18} color={c.faint} onPress={() => removeLine(line.key)} label={t('common.delete')} />
                  </Tap>
                </Animated.View>
              ))}
            </Card>
          )}
          {/* what is left: the whole point of the screen, so large; a tap puts it into a category */}
          {rest > 0 ? (
            <Tap onPress={startRest} scaleTo={0.98} style={s.rest} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={s.restLabel}>{t('split.rest')}</Text>
                <Text style={s.restSum}>{formatMoney(rest)}</Text>
              </View>
              <Text style={s.restAction}>{t('split.restTo')}</Text>
            </Tap>
          ) : (
            // all of it is laid out: a green check, as the connected Kaspi notifications have
            <Animated.View entering={FadeIn.duration(200)} style={s.done}>
              <View style={[s.doneCheck, { backgroundColor: c.income }]}>
                <Icon name="check" size={16} color={c.bg} />
              </View>
              <Text style={s.doneText}>{t('split.done')}</Text>
            </Animated.View>
          )}
        </ScrollView>
      )}

      <View style={[s.bottom, { paddingBottom: insets.bottom + 8 }, entry?.step === 'category' && s.bottomShrink]}>
        {/* right above the keypad, where the eye is */}
        <Problem text={problem} />
        {entry?.step === 'amount' && (
          <Keypad
            value={entry.expr}
            onChange={(v) => {
              setProblem(undefined);
              setEntry({ ...entry, expr: v });
            }}
            onEnter={enterAmount}
          />
        )}
        {entry?.step === 'category' && (
          <CategoryPanel kind="expense" categoryId={entry.categoryId} openRoot={openRoot} onOpen={setOpenRoot} onPick={pick} />
        )}
        {!entry && (
          <View style={s.actions}>
            {rest > 0 && <Button title={t('split.part')} icon="add" onPress={startPart} style={s.action} />}
            <Button title={t('common.save')} variant="primary" onPress={save} disabled={rest !== 0 || lines.length === 0} style={s.action} />
          </View>
        )}
      </View>

      <ConfirmSheet
        visible={leaveAsk}
        title={t('split.discardTitle')}
        lines={[t('split.discardText')]}
        confirm={t('split.leave')}
        danger
        onClose={() => setLeaveAsk(false)}
        onConfirm={() => {
          setLeaveAsk(false);
          setTimeout(() => router.back(), SHEET_CLOSE_MS);
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
    headerTitle: { ...t.headline, color: c.text, flex: 1, textAlign: 'center' },
    headerGap: { width: 40 },
    main: { flex: 1 },
    center: { justifyContent: 'center', paddingHorizontal: 16 },
    list: { padding: 16, gap: 12 },
    receipt: { ...t.subhead, color: c.muted, textAlign: 'center' },
    lines: { paddingVertical: 4, paddingHorizontal: 12 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
    lineBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    lineName: { ...t.callout, color: c.text, flex: 1 },
    lineSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    rest: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.accent },
    restLabel: { ...t.footnote, color: c.muted },
    restSum: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    restAction: { ...t.callout, fontWeight: '600', color: c.accent },
    done: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 10, marginTop: 4, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: c.surface },
    doneCheck: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    doneText: { ...t.callout, fontWeight: '600', color: c.text },
    of: { ...t.subhead, color: c.muted, textAlign: 'center', marginTop: 4 },
    bottom: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, gap: 8 },
    bottomShrink: { flexShrink: 1, maxHeight: '60%' },
    actions: { flexDirection: 'row', gap: 8 },
    action: { flex: 1 },
  }),
);
