import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, type LayoutChangeEvent, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { CategoryPanel } from '@/components/entry/CategoryPanel';
import { DetailsPanel } from '@/components/entry/DetailsPanel';
import { HeroAmount } from '@/components/entry/HeroAmount';
import { Icon } from '@/components/Icon';
import { Keypad } from '@/components/Keypad';
import { Tap } from '@/components/Tap';
import { Button, EmojiTile, IconButton, Segmented } from '@/components/ui';
import { getItems, getTransaction, type ManualInput, saveManual } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { evaluate, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { toLocalIso } from '@/lib/dates';
import { unionTags, withDraftTag } from '@/lib/notes';
import { addDraftLine, getDraftLine, resetDraft, updateDraftLine, useDraftLines } from '@/lib/groupDraft';
import { formatMoney, toTiyn } from '@/lib/money';
import { usePerfMount } from '@/lib/perf';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

/**
 * Manual entry in three steps on one screen; the bottom half (under the thumb) changes with the step:
 * amount (keypad) → category (grid) → details (date, comment, where). The top shows what's filled in so far,
 * a tap on it goes back to that step. Save is always at the bottom, enabled once amount and category are set;
 * "+" next to it saves and starts the next entry right away (same kind and date).
 * The switch on top also has Group: expenses entered one after another ("+" for the next), Save gathers them on a
 * group's screen. Income has no group, and "who from" instead of "where": salary, scholarship and interest are not bought anywhere.
 * On the details step the amount and the category sit right above the details card, under the thumb;
 * The amount stays where and as big as it was typed on the other steps; the category and "group"
 * pills appear under it. Save and "+" do nothing until the entry is complete.
 */
type Step = 'amount' | 'category' | 'details';
/** what the switch on top picks: a kind, or several expenses that end up as one group */
type Mode = Kind | 'group';
/** a part of a split purchase: its own amount and category; the rest of the total stays in the main category */
type Part = { expr: string; categoryId: number | null };
const amountOf = (expr: string) => {
  const v = evaluate(expr);
  return v != null ? toTiyn(v) : 0;
};

/** A new operation of a group on the screen that opened this one: it comes back there, unsaved. */
function draftInitial(key: number | undefined, date: string | undefined) {
  const input = key != null ? getDraftLine(key)?.input : undefined;
  return {
    kind: 'expense' as Kind,
    expr: input ? toExpression(input.amount / 100) : '',
    categoryId: input?.categoryId ?? null,
    parts: [] as Part[],
    note: input?.note ?? '',
    store: input?.store ?? '',
    counterparty: '',
    tags: input?.tags ?? [],
    occurredAt: input?.occurredAt ?? date ?? toLocalIso(new Date()),
  };
}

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
    counterparty: tx?.counterparty ?? '',
    tags: unionTags(list.map((it) => it.tags)),
    occurredAt: tx?.occurredAt ?? toLocalIso(new Date()),
  };
}

export default function AddScreen() {
  const { id: idParam, line, date } = useLocalSearchParams<{ id?: string; line?: string; date?: string }>();
  // on a group's screen: "new", or the key of the new operation being edited
  const forGroup = line != null;
  const [draftKey, setDraftKey] = useState(() => (forGroup && line !== 'new' ? Number(line) : undefined));
  usePerfMount('add screen', 'add');
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const groupColor = categoryColor(c, 'subs').color;
  // where the amount row stood on the amount step (y in the main area): the other steps keep it there
  const [amountTop, setAmountTop] = useState<number | null>(null);
  // "+" (save and add another) turns an edited entry into a new one
  const [editId, setEditId] = useState(() => (idParam ? Number(idParam) : undefined));
  const [init] = useState(() => (forGroup ? draftInitial(draftKey, date) : loadInitial(editId)));
  // editing opens on the filled-in summary; a new entry starts with the amount;
  // a receipt OFD never gave becomes a manual entry: amount and date are known, the category is not
  const firstStep: Step = !editId && draftKey == null ? 'amount' : init.categoryId == null ? 'category' : 'details';
  const [step, setStep] = useState<Step>(firstStep);
  const [kind, setKind] = useState<Kind>(init.kind);
  const [expr, setExpr] = useState(init.expr);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [parts, setParts] = useState<Part[]>(init.parts);
  // which amount and category the steps edit: the whole purchase (null) or one of its parts
  const [target, setTarget] = useState<number | null>(null);
  const [note, setNote] = useState(init.note);
  const [store, setStore] = useState(init.store);
  const [counterparty, setCounterparty] = useState(init.counterparty);
  const [tags, setTags] = useState(init.tags);
  const [tagDraft, setTagDraft] = useState('');
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();
  // several expenses entered one after another, then gathered on a group's screen
  const [groupMode, setGroupMode] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState<Mode | 'back' | null>(null);
  const drafts = useDraftLines();
  // what group mode entered goes with this screen, unless it was handed over to the group's screen;
  // a group's screen may sit under this one (editing its operation), its new operations are not ours
  const groupUsed = useRef(false);
  const toGroup = useRef(false);
  useEffect(
    () => () => {
      if (groupUsed.current && !toGroup.current) resetDraft();
    },
    [],
  );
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

  const changeKind = (k: Kind) => {
    setKind(k);
    if (category && category.kind !== k) {
      setCategoryId(null);
      setParts([]);
      setTarget(null);
      if (step === 'details') go('category');
    }
    if (k === 'income') setParts([]);
    setOpenRoot(null);
  };
  const switchMode = (m: Mode) => {
    groupUsed.current = true;
    resetDraft();
    setGroupMode(m === 'group');
    changeKind(m === 'group' ? 'expense' : m);
  };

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
    if (stepBack()) return;
    if (groupMode && drafts.length > 0) return setLeaveAsk('back');
    router.back();
  };
  const edgeSwipe = useEdgeSwipeBack(goBack);
  const onSystemBack = useEffectEvent(() => {
    if (stepBack()) return true;
    if (!groupMode || drafts.length === 0) return false;
    setLeaveAsk('back');
    return true;
  });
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
    // no keyboard here: a comment is rare, the date and "group" must stay in sight
    go('details');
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
    const input: ManualInput = {
      kind,
      amount: total,
      categoryId: category.id,
      parts: income ? [] : parts.map((p, i) => ({ categoryId: p.categoryId!, amount: partSums[i] })),
      note,
      store: income ? '' : store,
      counterparty: income ? counterparty : '',
      tags: withDraftTag(tags, tagDraft),
      occurredAt,
    };
    try {
      if (!forGroup && !groupMode) saveManual(input, editId);
      else if (draftKey != null) updateDraftLine(draftKey, input);
      else addDraftLine(input);
    } catch {
      // the guard lifts and what was entered stays: Save works again instead of going dead (AD6)
      saving.current = false;
      setProblem(t('add.saveFailed'));
      return false;
    }
    return true;
  };
  // in group mode Save gathers what was entered on the group's screen; an empty entry after "+" is just skipped
  const emptyEntry = total <= 0 && categoryId == null && parts.length === 0;
  const save = () => {
    const gatherOnly = groupMode && drafts.length > 0 && emptyEntry;
    // a second tap must not open the group's screen twice: the first one would close and drop the operations
    if (gatherOnly ? saving.current : !persist()) return;
    saving.current = true;
    // close the keyboard while this screen is still here to see it go
    Keyboard.dismiss();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (!groupMode) return router.back();
    toGroup.current = true;
    router.replace('/group/new');
  };
  // save and start the next one: same kind and date, empty, on the amount step
  const saveMore = () => {
    if (!persist()) return;
    Keyboard.dismiss();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // a new key each time: the notice replays for every save
    setNotice((n) => ({ text: t('add.saved', { amount: formatMoney(total) }), at: (n?.at ?? 0) + 1 }));
    setEditId(undefined);
    setDraftKey(undefined);
    setExpr('');
    setCategoryId(null);
    setParts([]);
    setTarget(null);
    setNote('');
    setStore('');
    setCounterparty('');
    setTags([]);
    setTagDraft('');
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
  // from react-native-keyboard-controller, like the rest of the app (KeyboardProvider in the root layout): reanimated's
  // useAnimatedKeyboard beside it would listen to the same window insets. Its height is negative while open
  const keyboard = useReanimatedKeyboardAnimation();
  const bottomPad = insets.bottom + 8;
  const typing = step === 'details';
  /** how far the bottom panel goes up: the keyboard's height minus the bottom padding it already had */
  const lift = useDerivedValue(() => {
    const kb = typing ? -keyboard.height.get() : 0;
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

  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      {/* its own header: it has to step back, and on iOS the native one covered the top of a sheet */}
      <View style={[s.header, { paddingTop: Platform.OS === 'ios' ? 8 : insets.top }]}>
        <IconButton icon="chevronLeft" color={c.text} onPress={goBack} label={t('common.back')} />
        <Text style={s.headerTitle} numberOfLines={1}>
          {forGroup ? t('group.line') : groupMode && drafts.length > 0 ? t('group.entering', { n: drafts.length }) : groupMode ? t('group.title') : editId ? t('add.edit') : t('add.new')}
        </Text>
        <View style={s.headerGap} />
      </View>
      <View style={s.top}>
        {!forGroup && (
          <Segmented<Mode>
            value={groupMode ? 'group' : kind}
            onChange={(m) => {
              if (m === 'group' ? groupMode : !groupMode) return m === 'group' ? undefined : changeKind(m);
              // leaving group mode drops what was entered for it, after asking
              if (groupMode && drafts.length > 0) return setLeaveAsk(m);
              switchMode(m);
            }}
            options={[
              { value: 'expense', label: t('tx.expense'), color: c.expense },
              { value: 'income', label: t('tx.income'), color: c.income },
              ...(editId ? [] : [{ value: 'group' as const, label: t('group.title'), color: groupColor, icon: 'group' as const }]),
            ]}
          />
        )}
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
                {categoryPill && <View style={s.pillRow}>{categoryPill}</View>}
                {partRows && <View style={s.parts}>{partRows}</View>}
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
            tagDraft={tagDraft}
            onTagDraft={setTagDraft}
            counterparty={counterparty}
            onCounterparty={setCounterparty}
            tags={tags}
            onTags={setTags}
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
          <Button title={t('common.save')} variant="primary" onPress={save} disabled={!ready && !(groupMode && drafts.length > 0 && emptyEntry)} style={s.saveButton} />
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
      <ConfirmSheet
        visible={leaveAsk != null}
        title={t('group.discardTitle')}
        lines={[t('group.discardText', { n: drafts.length })]}
        confirm={t('group.leave')}
        danger
        onClose={() => setLeaveAsk(null)}
        onConfirm={() => {
          const next = leaveAsk;
          setLeaveAsk(null);
          if (next === 'back') return setTimeout(() => router.back(), SHEET_CLOSE_MS);
          if (next) switchMode(next);
        }}
      />
    </View>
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
    bottom: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    // the category grid may be taller than the room left: it scrolls instead of pushing Save off screen
    bottomShrink: { flexShrink: 1 },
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
