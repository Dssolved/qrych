import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, type LayoutChangeEvent, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  LinearTransition,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarSheet } from '@/components/CalendarSheet';
import { Icon } from '@/components/Icon';
import { Keypad } from '@/components/Keypad';
import { Tap } from '@/components/Tap';
import { Button, EmojiTile, IconButton, Segmented } from '@/components/ui';
import { frequentCategories, getItems, getTransaction, noteHistory, saveManual, storeUses, taggedNotes } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { evaluate, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { formatDate, formatDay, fromLocalIso, isSameDay, toLocalIso } from '@/lib/dates';
import { tileLines } from '@/lib/labels';
import { formatMoney, toTiyn } from '@/lib/money';
import { completeTag, suggestNotes, suggestTags, typedTag } from '@/lib/notes';
import { usePerfMount } from '@/lib/perf';
import { suggestStores } from '@/lib/stores';
import { makeStyles, usePalette } from '@/lib/theme';
import { useLocale } from '@/i18n';

/**
 * Manual entry in three steps on one screen; the bottom half (under the thumb) changes with the step:
 * amount (keypad) → category (grid) → details (date, comment, where). The top shows what's filled in so far,
 * a tap on it goes back to that step. Save is always at the bottom, enabled once amount and category are set;
 * "+" next to it saves and starts the next entry right away (same kind and date).
 * Income has no split and no "where": salary, scholarship and interest are not bought anywhere.
 * On the details step the amount and the category sit right above the details card, under the thumb;
 * The amount stays where and as big as it was typed on the other steps; the category and "split"
 * pills appear under it. Save and "+" do nothing until the entry is complete.
 */
type Step = 'amount' | 'category' | 'details';
/** a part of a split purchase: its own amount and category; the rest of the total stays in the main category */
type Part = { expr: string; categoryId: number | null };
/** which detail field is being typed in: suggestions follow it */
type Field = 'note' | 'store' | null;

const amountOf = (expr: string) => {
  const v = evaluate(expr);
  return v != null ? toTiyn(v) : 0;
};

/** suggestion rows come and go: what is below them slides instead of jumping */
const ROW_LAYOUT = LinearTransition.duration(150);

function loadInitial(id?: number) {
  const tx = id ? getTransaction(id) : undefined;
  const list = id ? getItems(id) : [];
  return {
    kind: tx?.kind ?? ('expense' as Kind),
    expr: tx ? toExpression(tx.total / 100) : '',
    categoryId: list[0]?.categoryId ?? null,
    parts: list.slice(1).map((it): Part => ({ expr: toExpression(it.sum / 100), categoryId: it.categoryId })),
    note: tx?.note ?? '',
    store: tx?.storeName ?? '',
    occurredAt: tx?.occurredAt ?? toLocalIso(new Date()),
  };
}

export default function AddScreen() {
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  usePerfMount('add screen', 'add');
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  // where the amount row stood on the amount step (y in the main area): the other steps keep it there
  const [amountTop, setAmountTop] = useState<number | null>(null);
  // "+" (save and add another) turns an edited entry into a new one
  const [editId, setEditId] = useState(() => (idParam ? Number(idParam) : undefined));
  const [init] = useState(() => loadInitial(editId));
  // editing opens on the filled-in summary; a new entry starts with the amount;
  // a receipt OFD never gave becomes a manual entry: amount and date are known, the category is not
  const firstStep: Step = !editId ? 'amount' : init.categoryId == null ? 'category' : 'details';
  const [step, setStep] = useState<Step>(firstStep);
  const [kind, setKind] = useState<Kind>(init.kind);
  const [expr, setExpr] = useState(init.expr);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [parts, setParts] = useState<Part[]>(init.parts);
  // which amount and category the steps edit: the whole purchase (null) or one of its parts
  const [target, setTarget] = useState<number | null>(null);
  const [note, setNote] = useState(init.note);
  const [store, setStore] = useState(init.store);
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();
  // after "+": what was just saved, until the next amount is typed
  const [notice, setNotice] = useState<{ text: string; at: number }>();

  const total = amountOf(expr);
  const partSums = parts.map((p) => amountOf(p.expr));
  const rest = total - partSums.reduce((a, b) => a + b, 0);
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const partsReady = parts.every((p, i) => p.categoryId != null && partSums[i] > 0);
  const ready = total > 0 && !!category && category.kind === kind && rest > 0 && partsReady;
  const editedExpr = target == null ? expr : (parts[target]?.expr ?? '');
  const editedValue = evaluate(editedExpr);
  const income = kind === 'income';

  const go = (next: Step) => {
    setProblem(undefined);
    setOpenRoot(null);
    setStep(next);
  };
  const updatePart = (i: number, patch: Partial<Part>) =>
    setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const removePart = (i: number) => setParts((ps) => ps.filter((_, j) => j !== i));

  // leaving a part half-done (no amount or category yet) drops it
  const closePart = () => {
    if (target != null && (parts[target]?.categoryId == null || partSums[target] <= 0)) removePart(target);
    setTarget(null);
    go('details');
  };

  /** One step back; false when there is no step to go back to. */
  const stepBack = () => {
    if (step === 'category' && openRoot != null) {
      setOpenRoot(null);
      return true;
    }
    if (target != null && step !== 'details') {
      closePart();
      return true;
    }
    if (step === firstStep) return false;
    go(firstStep === 'details' ? 'details' : step === 'details' ? 'category' : 'amount');
    return true;
  };
  // back walks the steps before closing the screen: the header button, the iOS edge swipe, Android's system back
  const goBack = () => {
    Keyboard.dismiss();
    if (!stepBack()) router.back();
  };
  const edgeSwipe = useEdgeSwipeBack(goBack);
  const onSystemBack = useEffectEvent(() => stepBack());
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onSystemBack());
    return () => sub.remove();
  }, []);

  const enterAmount = () => {
    if (target == null) {
      if (total <= 0) return setProblem(t('add.needAmount'));
      return go(category && category.kind === kind ? 'details' : 'category');
    }
    if (partSums[target] <= 0) return setProblem(t('add.needAmount'));
    if (rest <= 0) return setProblem(t('add.partTooBig'));
    if (parts[target].categoryId != null) return closePart();
    go('category');
  };

  const pick = (cid: number) => {
    if (target != null) {
      updatePart(target, { categoryId: cid });
      setTarget(null);
      return go('details');
    }
    setCategoryId(cid);
    // no keyboard here: a comment is rare, the date and "split" must stay in sight
    go('details');
  };

  const split = () => {
    setParts((ps) => [...ps, { expr: '', categoryId: null }]);
    setTarget(parts.length);
    go('amount');
  };

  const toAmount = () => {
    setTarget(null);
    go('amount');
  };
  const toCategory = () => {
    setTarget(null);
    go('category');
  };

  // a double tap on Save (or "+") must not store the entry twice
  const saving = useRef(false);
  /** Saves the entry; false (with the reason shown) when something is missing. */
  const persist = () => {
    if (saving.current) return false;
    const missing =
      total <= 0
        ? t('add.needAmount')
        : !category || category.kind !== kind
          ? t('add.needCategory')
          : rest <= 0 || !partsReady
            ? t('add.partTooBig')
            : null;
    if (missing || !category) {
      setProblem(missing ?? t('add.needCategory'));
      return false;
    }
    saving.current = true;
    saveManual(
      {
        kind,
        amount: total,
        categoryId: category.id,
        parts: income ? [] : parts.map((p, i) => ({ categoryId: p.categoryId!, amount: partSums[i] })),
        note,
        store: income ? '' : store,
        occurredAt,
      },
      editId,
    );
    return true;
  };
  const save = () => {
    if (!persist()) return;
    // close the keyboard while this screen is still here to see it go
    Keyboard.dismiss();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };
  // save and start the next one: same kind and date, empty, on the amount step
  const saveMore = () => {
    if (!persist()) return;
    Keyboard.dismiss();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // a new key each time: the notice replays for every save
    setNotice((n) => ({ text: t('add.saved', { amount: formatMoney(total) }), at: (n?.at ?? 0) + 1 }));
    setEditId(undefined);
    setExpr('');
    setCategoryId(null);
    setParts([]);
    setTarget(null);
    setNote('');
    setStore('');
    go('amount');
    // the guard lifts once the next frame shows the empty entry
    requestAnimationFrame(() => {
      saving.current = false;
    });
  };

  // The bottom panel rides above the system keyboard, only on the details step (the keyboard's height can
  // come in stale from a screen that closed with the keyboard open, and the keypad must stay at the bottom).
  // Transforms only, on the UI thread: nothing is laid out again while the keyboard moves, so the amount
  // never drops out for a frame. The app is edge-to-edge: the translucent flags keep Reanimated from
  // changing the window's margins, which re-laid the whole screen out when the keyboard opened.
  const keyboard = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  const bottomPad = insets.bottom + 8;
  const typing = step === 'details';
  /** how far the bottom panel goes up: the keyboard's height minus the bottom padding it already had */
  const lift = useDerivedValue(() => {
    const kb = typing ? keyboard.height.get() : 0;
    return kb > 0 ? Math.max(0, kb + 8 - bottomPad) : 0;
  });
  const panelLift = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.get() }] }));
  // main area height and the hero's bottom, measured with the keyboard closed
  const mainHeight = useSharedValue(0);
  const heroBottom = useSharedValue(0);
  // while the keyboard is up the hero (amount + pills) shrinks from its bottom and moves just above the panel
  const heroLift = useAnimatedStyle(() => {
    const l = lift.get();
    const room = mainHeight.get() - l - 16;
    const over = heroBottom.get() > 0 ? Math.max(0, heroBottom.get() - room) : 0;
    return {
      transform: [{ translateY: -over }, { scale: interpolate(l, [0, 260], [1, 0.8], Extrapolation.CLAMP) }],
    };
  });

  // opened straight on the details (editing), there was no amount step to keep the place of: centered
  const steady = amountTop != null;
  const heroY = useRef(0);
  const pickedFor = target == null ? categoryId : (parts[target]?.categoryId ?? null);
  const showCategory = !!category && category.kind === kind;
  const canSplit = !income && step === 'details' && showCategory && total > 0;

  // the main category and the parts of a split purchase, for both layouts of the top
  const partRows =
    parts.length === 0 || !showCategory
      ? null
      : [
          <PartRow key="main" categoryId={category.id} amount={rest} onPress={toCategory} />,
          ...parts.map((p, i) =>
            p.categoryId == null ? (
              // the part whose category is being picked right now
              i === target &&
              partSums[i] > 0 && <PartRow key={i} categoryId={null} label={t('add.needCategory')} amount={partSums[i]} />
            ) : (
              <PartRow
                key={i}
                categoryId={p.categoryId}
                amount={partSums[i]}
                onPress={() => {
                  setTarget(i);
                  go('amount');
                }}
                onRemove={() => removePart(i)}
              />
            ),
          ),
        ];
  const categoryPill = showCategory && !partRows && (
    <Tap onPress={toCategory} scaleTo={0.96} style={s.pill}>
      <Text style={s.pillText} numberOfLines={1}>{`${category.icon} ${cats.fullName(category.id)}`}</Text>
    </Tap>
  );
  // "split" by meaning, not a "+": a secondary pill next to the category, or a line under it
  const splitPill = canSplit && !partRows && (
    <Tap onPress={split} scaleTo={0.96} style={s.splitPill} accessibilityLabel={t('add.split')}>
      <Icon name="split" size={16} color={c.muted} />
      <Text style={s.splitPillText}>{t('add.splitShort')}</Text>
    </Tap>
  );
  // a split purchase has no category pill to sit next to: another part is added from under the list
  const splitLine = canSplit && partRows && (
    <Tap onPress={split} scaleTo={0.96} style={s.splitLine}>
      <Icon name="split" size={16} color={c.muted} />
      <Text style={s.splitText}>{t('add.split')}</Text>
    </Tap>
  );

  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      {/* its own header: it has to step back, and on iOS the native one covered the top of a sheet */}
      <View style={[s.header, { paddingTop: Platform.OS === 'ios' ? 8 : insets.top }]}>
        <IconButton icon="chevronLeft" color={c.text} onPress={goBack} label={t('common.back')} />
        <Text style={s.headerTitle} numberOfLines={1}>
          {editId ? t('add.edit') : t('add.new')}
        </Text>
        <View style={s.headerGap} />
      </View>
      <View style={s.top}>
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            if (category && category.kind !== k) {
              setCategoryId(null);
              setParts([]);
              setTarget(null);
              if (step === 'details') go('category');
            }
            if (k === 'income') setParts([]);
            setOpenRoot(null);
          }}
          options={[
            { value: 'expense', label: t('tx.expense'), color: c.expense },
            { value: 'income', label: t('tx.income'), color: c.income },
          ]}
        />
      </View>

      {/* typing the amount: centered above the keypad; later: exactly where it was typed */}
      <View
        style={s.main}
        onLayout={(e) => {
          if (!Keyboard.isVisible()) mainHeight.set(e.nativeEvent.layout.height);
        }}>
        <Animated.View
          layout={LinearTransition.duration(220)}
          style={step !== 'amount' && steady ? [s.heroAt, { top: amountTop }] : s.hero}
          onLayout={(e: LayoutChangeEvent) => {
            const { y, height } = e.nativeEvent.layout;
            if (!Keyboard.isVisible()) heroBottom.set(y + height);
            if (step === 'amount') heroY.current = y;
          }}>
          <Animated.View style={[s.heroInner, heroLift]}>
            {step === 'amount' && target != null && (
              <Text style={s.caption}>{t('add.partOf', { rest: formatMoney(rest + partSums[target]) })}</Text>
            )}
            <HeroAmount
              text={step === 'amount' ? formatExpression(editedExpr) : formatMoney(total, { currency: false })}
              empty={step === 'amount' && !editedExpr}
              onPress={step === 'amount' ? undefined : toAmount}
              notice={step === 'amount' && target == null ? notice : undefined}
              onRowLayout={(y) => {
                if (step === 'amount') setAmountTop(heroY.current + y);
              }}
            />
            {step === 'amount' && hasOperator(editedExpr) && (
              <Animated.Text entering={FadeIn.duration(150)} style={s.preview}>
                = {editedValue != null ? formatMoney(toTiyn(editedValue)) : '…'}
              </Animated.Text>
            )}
            {step !== 'amount' && (
              <Animated.View entering={FadeIn.duration(180)} style={s.heroBelow}>
                {(categoryPill || splitPill) && (
                  <View style={s.pillRow}>
                    {categoryPill}
                    {splitPill}
                  </View>
                )}
                {partRows && <View style={s.parts}>{partRows}</View>}
                {splitLine}
              </Animated.View>
            )}
          </Animated.View>
        </Animated.View>
      </View>

      <Animated.View style={[s.bottom, step !== 'amount' && s.bottomShrink, { paddingBottom: bottomPad }, panelLift]}>
        {step === 'amount' && (
          <Keypad
            value={editedExpr}
            onChange={(v) => {
              setProblem(undefined);
              if (target == null) setExpr(v);
              else updatePart(target, { expr: v });
            }}
            onEnter={enterAmount}
          />
        )}
        {step === 'category' && (
          <CategoryPanel kind={kind} categoryId={pickedFor} openRoot={openRoot} onOpen={setOpenRoot} onPick={pick} />
        )}
        {step === 'details' && (
          <DetailsPanel
            income={income}
            note={note}
            onNote={setNote}
            store={store}
            onStore={setStore}
            categoryId={categoryId}
            occurredAt={occurredAt}
            onDate={setOccurredAt}
            onSubmit={save}
          />
        )}
        {problem && (
          <Animated.Text entering={FadeIn} style={s.problem}>
            {problem}
          </Animated.Text>
        )}
        {/* always in place, also while a part is entered: the keypad must not jump under the thumb */}
        <View style={s.saveRow}>
          {/* incomplete: they just don't respond — no message, no press animation */}
          <Button title={t('common.save')} variant="primary" onPress={save} disabled={!ready} style={s.saveButton} />
          <Tap
            onPress={saveMore}
            disabled={!ready}
            scaleTo={0.9}
            accessibilityRole="button"
            accessibilityLabel={t('add.saveMore')}
            accessibilityState={{ disabled: !ready }}
            style={[s.moreButton, !ready && s.notReady]}>
            <Icon name="add" size={24} color={c.text} />
          </Tap>
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * The amount, the same size on every step. The "saved" notice floats above it, outside the
 * layout, so it never pushes the amount.
 */
function HeroAmount({
  text,
  empty,
  notice,
  onPress,
  onRowLayout,
}: {
  text: string;
  empty: boolean;
  notice?: { text: string; at: number };
  onPress?: () => void;
  onRowLayout: (y: number) => void;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    <View onLayout={(e) => onRowLayout(e.nativeEvent.layout.y)}>
      {notice && <SavedNotice key={notice.at} text={notice.text} />}
      <Tap onPress={onPress} disabled={!onPress} scaleTo={0.97}>
        <View style={s.amountRow}>
          {/* neutral while typing: red and green are for the list */}
          <Text style={[s.amount, { color: empty ? c.faint : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {text}
          </Text>
          <Text style={s.currency}>₸</Text>
        </View>
      </Tap>
    </View>
  );
}

/** "✓ Сохранено · 700 ₸" after "+": fades in with a small rise, stays 3.5 s (also while the next amount is typed), fades out. */
function SavedNotice({ text }: { text: string }) {
  const s = useStyles();
  const c = usePalette();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withSequence(withTiming(1, { duration: 150 }), withDelay(3500, withTiming(0, { duration: 250 }))));
  }, [shown]);
  const anim = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateY: (1 - shown.get()) * 6 }] }));
  return (
    <Animated.View style={[s.savedWrap, anim]} pointerEvents="none">
      <View style={s.saved}>
      <Icon name="done" size={16} color={c.income} />
      <Text style={s.savedText}>{text}</Text>
      </View>
    </Animated.View>
  );
}

/** One part of a split purchase (or the rest in the main category): tap edits it, × removes it. */
function PartRow({
  categoryId,
  label,
  amount,
  onPress,
  onRemove,
}: {
  categoryId: number | null;
  label?: string;
  amount: number;
  onPress?: () => void;
  onRemove?: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  const cats = useCategories();
  const { t } = useTranslation();
  return (
    <Tap highlight onPress={onPress} disabled={!onPress} style={s.partRow}>
      {categoryId != null && <EmojiTile emoji={cats.icon(categoryId)} colorKey={cats.colorKey(categoryId)} size={28} />}
      <Text style={[s.partName, categoryId == null && { color: c.muted }]} numberOfLines={1}>
        {label ?? cats.fullName(categoryId)}
      </Text>
      <Text style={s.partSum}>{formatMoney(amount)}</Text>
      {onRemove ? (
        <IconButton icon="close" size={18} color={c.faint} onPress={onRemove} label={t('common.delete')} />
      ) : (
        <View style={s.partGap} />
      )}
    </Tap>
  );
}

type Tile = { key: string; id: number; icon: string; label: string; active: boolean; more: boolean; onPress: () => void };

/** Frequent picks as a row of chips on top, then sections; a section with subcategories opens in place, "back" sits at the bottom. */
function CategoryPanel({
  kind,
  categoryId,
  openRoot,
  onOpen,
  onPick,
}: {
  kind: Kind;
  categoryId: number | null;
  openRoot: number | null;
  onOpen: (id: number | null) => void;
  onPick: (id: number) => void;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const frequentIds = useDbQuery(() => frequentCategories(kind, 8), ['transactions', 'items'], kind);
  const frequent = frequentIds.filter((cid) => cats.roots(kind).some((r) => r.id === cats.rootOf(cid)?.id && !cats.byId.get(cid)?.archived)).slice(0, 4);
  const selectedRoot = categoryId != null ? cats.rootOf(categoryId)?.id : undefined;

  const tiles: Tile[] =
    openRoot == null
      ? cats.roots(kind).map((root) => {
          const more = cats.children(root.id).length > 0;
          return {
            key: `r${root.id}`,
            id: root.id,
            icon: root.icon,
            label: cats.name(root.id),
            active: selectedRoot === root.id,
            more,
            onPress: () => (more ? onOpen(root.id) : onPick(root.id)),
          };
        })
      : [
          {
            key: `w${openRoot}`,
            id: openRoot,
            icon: cats.icon(openRoot),
            label: t('picker.whole'),
            active: categoryId === openRoot,
            more: false,
            onPress: () => onPick(openRoot),
          },
          ...cats.children(openRoot).map(
            (ch): Tile => ({
              key: `c${ch.id}`,
              id: ch.id,
              icon: ch.icon,
              label: cats.name(ch.id),
              active: categoryId === ch.id,
              more: false,
              onPress: () => onPick(ch.id),
            }),
          ),
        ];

  return (
    <View style={{ flexShrink: 1 }}>
      {openRoot == null && frequent.length > 0 && (
        <View style={s.frequent}>
          <Text style={s.sectionLabel}>{t('add.frequent')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {frequent.map((cid) => (
              <Tap key={cid} onPress={() => onPick(cid)} scaleTo={0.95} style={[s.freqChip, categoryId === cid && s.freqChipActive]}>
                <Text style={s.freqText} numberOfLines={1}>{`${cats.icon(cid)} ${cats.fullName(cid)}`}</Text>
              </Tap>
            ))}
          </ScrollView>
        </View>
      )}
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 4 }}>
        {openRoot != null && <Text style={s.sectionLabel}>{`${cats.icon(openRoot)} ${cats.name(openRoot)}`}</Text>}
        <Animated.View key={openRoot ?? 'roots'} entering={FadeIn.duration(160)} style={s.grid}>
          {tiles.map((tile) => (
            <CategoryTile key={tile.key} tile={tile} />
          ))}
        </Animated.View>
      </ScrollView>
      {openRoot != null && (
        <Button title={`‹ ${t('add.allCategories')}`} onPress={() => onOpen(null)} style={{ marginTop: 6 }} />
      )}
    </View>
  );
}

function CategoryTile({ tile }: { tile: Tile }) {
  const s = useStyles();
  const c = usePalette();
  // one line per word group, shrinking to fit: a long word gets smaller instead of breaking in the middle
  const lines = tileLines(tile.label);
  return (
    <View style={s.tileWrap}>
      <Tap onPress={tile.onPress} highlight style={[s.tile, tile.active && s.tileActive]}>
        <Text style={s.tileIcon}>{tile.icon}</Text>
        <Text
          style={[s.tileText, tile.active && { color: c.text }]}
          numberOfLines={Math.max(1, lines.length)}
          adjustsFontSizeToFit
          minimumFontScale={0.7}>
          {lines.join('\n')}
        </Text>
        {tile.more && <View style={s.moreDot} />}
      </Tap>
    </View>
  );
}

/** "Сегодня, 3 ноября" / "Вчера, 2 ноября" / "30 октября, чт" */
function useDayLabel(iso: string) {
  const { t } = useTranslation();
  const loc = useLocale();
  const [today] = useState(() => new Date());
  const d = fromLocalIso(iso);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const date = formatDate(d, { day: 'numeric', month: 'long' }, loc);
  if (isSameDay(d, today)) return t('add.dayLabel', { day: t('add.today'), date });
  if (isSameDay(d, yesterday)) return t('add.dayLabel', { day: t('add.yesterday'), date });
  return formatDay(iso, loc);
}

/**
 * Date, comment (optional, with suggestions from past comments and #tags) and where (expenses only,
 * places of the picked category first). Nothing opens the keyboard by itself: only a tap on a field.
 */
function DetailsPanel({
  income,
  note,
  onNote,
  store,
  onStore,
  categoryId,
  occurredAt,
  onDate,
  onSubmit,
}: {
  income: boolean;
  note: string;
  onNote: (v: string) => void;
  store: string;
  onStore: (v: string) => void;
  categoryId: number | null;
  occurredAt: string;
  onDate: (v: string) => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const history = useDbQuery(noteHistory, ['transactions', 'items']);
  const tagged = useDbQuery(taggedNotes, ['transactions']);
  const places = useDbQuery(storeUses, ['transactions', 'items']);
  const [field, setField] = useState<Field>(null);
  const [calendar, setCalendar] = useState(false);
  const dayLabel = useDayLabel(occurredAt);

  const tagQuery = typedTag(note);
  const noteChips =
    tagQuery != null
      ? suggestTags(tagged, tagQuery, 8).map((tag) => ({ label: `#${tag}`, apply: () => onNote(completeTag(note, tag)) }))
      : suggestNotes(history, { query: field === 'note' ? note : '', categoryId, limit: 6 })
          .filter((n) => n !== note)
          .map((n) => ({ label: n, apply: () => onNote(n) }));
  const storeChips = suggestStores(places, { query: store, categoryId, limit: 8 }).map((n) => ({ label: n, apply: () => onStore(n) }));

  const pickDay = (d: Date) => {
    const next = fromLocalIso(occurredAt);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    onDate(toLocalIso(next));
    setCalendar(false);
  };

  const input = (which: 'note' | 'store', autoFocus: boolean, style: object) => (
    <TextInput
      value={which === 'note' ? note : store}
      onChangeText={which === 'note' ? onNote : onStore}
      autoFocus={autoFocus}
      placeholder={which === 'note' ? t('add.notePlaceholder') : t('add.where')}
      placeholderTextColor={c.faint}
      returnKeyType="done"
      submitBehavior="blurAndSubmit"
      onSubmitEditing={onSubmit}
      onFocus={() => setField(which)}
      onBlur={() => setField((f) => (f === which ? null : f))}
      style={style}
    />
  );

  const calendarSheet = (
    <CalendarSheet visible={calendar} value={fromLocalIso(occurredAt)} onPick={pickDay} onClose={() => setCalendar(false)} />
  );

  return (
    <Animated.View layout={ROW_LAYOUT} style={s.detailCard}>
      <Tap highlight onPress={() => setCalendar(true)} style={s.detailRow} accessibilityLabel={t('add.date')}>
        <Icon name="calendar" size={20} color={c.muted} />
        <Text style={s.detailText} numberOfLines={1}>
          {dayLabel}
        </Text>
        <Icon name="chevronRight" size={20} color={c.faint} />
      </Tap>
      <View style={[s.detailRow, s.detailDivider]}>
        <Icon name="note" size={20} color={c.muted} />
        {input('note', false, s.detailInput)}
      </View>
      {field !== 'store' && noteChips.length > 0 && <Suggestions chips={noteChips} inset />}
      {!income && (
        <Animated.View layout={ROW_LAYOUT} style={[s.detailRow, s.detailDivider]}>
          <Icon name="place" size={20} color={c.muted} />
          {input('store', false, s.detailInput)}
        </Animated.View>
      )}
      {field === 'store' && storeChips.length > 0 && <Suggestions chips={storeChips} inset />}
      {calendarSheet}
    </Animated.View>
  );
}

/** A row of suggestion chips; appears and goes with a short fade, the rows below slide (layout) instead of jumping. */
function Suggestions({ chips, inset }: { chips: { label: string; apply: () => void }[]; inset?: boolean }) {
  const s = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} layout={ROW_LAYOUT}>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={[s.chips, inset && s.chipsInset]}>
      {chips.map((chip) => (
        <Tap key={chip.label} onPress={chip.apply} scaleTo={0.95} style={s.suggestion}>
          <Text style={s.suggestionText} numberOfLines={1}>
            {chip.label}
          </Text>
        </Tap>
      ))}
    </ScrollView>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
    headerTitle: { ...t.headline, color: c.text, flex: 1, textAlign: 'center' },
    headerGap: { width: 40 },
    top: { paddingHorizontal: 16, paddingTop: 8 },
    // the free space between the kind switch and the bottom panel: what is filled in so far, centered
    main: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    hero: { alignItems: 'center' },
    // steady: the amount row stays exactly where it was typed
    heroAt: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
    // shrinks towards its bottom while the keyboard is up
    heroInner: { alignItems: 'center', alignSelf: 'stretch', transformOrigin: 'center bottom' },
    heroBelow: { alignItems: 'center', gap: 10, alignSelf: 'stretch' },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    preview: { ...t.lead, color: c.muted, fontVariant: ['tabular-nums'], marginTop: 2 },
    caption: { ...t.subhead, color: c.muted, marginBottom: 6 },
    pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: c.surface, flexShrink: 1 },
    pillText: { ...t.callout, fontWeight: '500', color: c.text },
    parts: { alignSelf: 'stretch', backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    partRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 4, minHeight: 44 },
    partName: { ...t.callout, color: c.text, flex: 1 },
    partSum: { ...t.callout, color: c.text, fontVariant: ['tabular-nums'] },
    partGap: { width: 40 },
    pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, maxWidth: '100%' },
    splitPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
    },
    splitPillText: { ...t.callout, color: c.muted },
    splitLine: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 8 },
    // above the amount, out of the layout
    savedWrap: { position: 'absolute', bottom: '100%', left: 0, right: 0, alignItems: 'center', marginBottom: 8 },
    saved: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: c.surface,
    },
    savedText: { ...t.subhead, color: c.text, fontVariant: ['tabular-nums'] },
    splitText: { ...t.subhead, color: c.muted },
    bottom: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    // the category grid may be taller than the room left: it scrolls instead of pushing Save off screen
    bottomShrink: { flexShrink: 1 },
    sectionLabel: { ...t.footnote, color: c.muted, marginHorizontal: 4, marginBottom: 4, marginTop: 2 },
    frequent: { marginBottom: 8 },
    freqChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      maxWidth: 220,
    },
    freqChipActive: { borderColor: c.accent },
    freqText: { ...t.subhead, color: c.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    tileWrap: { width: '25%', padding: 3 },
    tile: {
      height: 74,
      borderRadius: 14,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 4,
      gap: 3,
      borderWidth: 1.5,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    tileActive: { borderColor: c.accent, backgroundColor: c.surfaceAlt },
    tileIcon: { fontSize: 22 },
    tileText: { ...t.micro, color: c.muted, textAlign: 'center', alignSelf: 'stretch' },
    moreDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: c.faint },
    detailCard: { backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 48 },
    detailDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    detailText: { ...t.body, color: c.text, flex: 1 },
    detailInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    chips: { gap: 6 },
    chipsInset: { paddingHorizontal: 14, paddingBottom: 10 },
    suggestion: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: c.surfaceAlt, maxWidth: 240 },
    suggestionText: { ...t.subhead, color: c.text },
    problem: { ...t.subhead, color: c.danger, textAlign: 'center', marginTop: 6 },
    saveRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    saveButton: { flex: 1 },
    moreButton: {
      width: 52,
      borderRadius: 14,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notReady: { opacity: 0.5 },
  }),
);
