import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Keypad } from '@/components/Keypad';
import { Tap } from '@/components/Tap';
import { Button, EmojiTile, IconButton, Segmented } from '@/components/ui';
import { frequentCategories, getItems, getTransaction, noteHistory, saveManual, storeNames, taggedNotes } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { evaluate, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { formatDay, fromLocalIso, isSameDay, toLocalIso } from '@/lib/dates';
import { formatMoney, toTiyn } from '@/lib/money';
import { completeTag, suggestNotes, suggestTags, typedTag } from '@/lib/notes';
import { usePerfMount } from '@/lib/perf';
import { makeStyles, usePalette } from '@/lib/theme';

/**
 * Manual entry in three steps on one screen; the bottom half (under the thumb) changes with the step:
 * amount (keypad) → category (grid) → details (comment, date). The top shows what's filled in so far,
 * a tap on it goes back to that step. Save is always at the bottom, enabled once amount and category are set.
 */
type Step = 'amount' | 'category' | 'details';
/** a part of a split purchase: its own amount and category; the rest of the total stays in the main category */
type Part = { expr: string; categoryId: number | null };

const amountOf = (expr: string) => {
  const v = evaluate(expr);
  return v != null ? toTiyn(v) : 0;
};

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
  const id = idParam ? Number(idParam) : undefined;
  usePerfMount('add screen', 'add');
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [init] = useState(() => loadInitial(id));
  // editing opens on the filled-in summary; a new entry starts with the amount;
  // a receipt OFD never gave becomes a manual entry: amount and date are known, the category is not
  const firstStep: Step = !id ? 'amount' : init.categoryId == null ? 'category' : 'details';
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
  // the comment gets the keyboard right after a category is picked, not when editing opens
  const [focusNote, setFocusNote] = useState(false);
  const [problem, setProblem] = useState<string>();

  const total = amountOf(expr);
  const partSums = parts.map((p) => amountOf(p.expr));
  const rest = total - partSums.reduce((a, b) => a + b, 0);
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const partsReady = parts.every((p, i) => p.categoryId != null && partSums[i] > 0);
  const ready = total > 0 && !!category && category.kind === kind && rest > 0 && partsReady;
  const moneyColor = kind === 'income' ? c.income : c.expense;
  const editedExpr = target == null ? expr : (parts[target]?.expr ?? '');
  const editedValue = evaluate(editedExpr);

  const go = (next: Step) => {
    setProblem(undefined);
    setOpenRoot(null);
    setFocusNote(false);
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

  // system back walks the steps back before closing the screen
  const onBack = useEffectEvent(() => {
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
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onBack());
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
    go('details');
    setFocusNote(true);
  };

  const split = () => {
    setParts((ps) => [...ps, { expr: '', categoryId: null }]);
    setTarget(parts.length);
    go('amount');
  };

  // a double tap on Save must not store the entry twice (and go back two screens)
  const saved = useRef(false);
  const save = () => {
    if (saved.current) return;
    if (total <= 0) return setProblem(t('add.needAmount'));
    if (!category || category.kind !== kind) return setProblem(t('add.needCategory'));
    if (rest <= 0 || !partsReady) return setProblem(t('add.partTooBig'));
    saved.current = true;
    saveManual(
      {
        kind,
        amount: total,
        categoryId: category.id,
        parts: parts.map((p, i) => ({ categoryId: p.categoryId!, amount: partSums[i] })),
        note,
        store,
        occurredAt,
      },
      id,
    );
    // close the keyboard while this screen is still here to see it go
    Keyboard.dismiss();
    router.back();
  };

  // the bottom panel rides above the system keyboard, only on the comment step: the keyboard's height can
  // come in stale from a screen that closed with the keyboard open, and the keypad must stay at the bottom
  const keyboard = useAnimatedKeyboard();
  const bottomPad = insets.bottom + 8;
  const typing = step === 'details';
  const lift = useAnimatedStyle(() => {
    const kb = typing ? keyboard.height.get() : 0;
    return { paddingBottom: kb > 0 ? kb + 8 : bottomPad };
  });

  const pickedFor = target == null ? categoryId : (parts[target]?.categoryId ?? null);
  const showCategory = !!category && category.kind === kind;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: id ? t('add.edit') : t('add.new') }} />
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
            setOpenRoot(null);
          }}
          options={[
            { value: 'expense', label: t('tx.expense'), color: c.expense },
            { value: 'income', label: t('tx.income'), color: c.income },
          ]}
        />
      </View>

      {step === 'amount' ? (
        <View style={s.amountBox}>
          {target != null && (
            <Text style={s.partCaption}>{t('add.partOf', { rest: formatMoney(rest + partSums[target]) })}</Text>
          )}
          <View style={s.amountRow}>
            <Text style={[s.amount, { color: editedExpr ? moneyColor : c.faint }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatExpression(editedExpr)}
            </Text>
            <Text style={s.currency}>₸</Text>
          </View>
          {hasOperator(editedExpr) && (
            <Animated.Text entering={FadeIn.duration(150)} style={s.preview}>
              = {editedValue != null ? formatMoney(toTiyn(editedValue)) : '…'}
            </Animated.Text>
          )}
        </View>
      ) : (
        <ScrollView style={s.summaryScroll} contentContainerStyle={s.summary}>
          <Tap
            highlight
            onPress={() => {
              setTarget(null);
              go('amount');
            }}
            style={s.summaryRow}>
            <Text style={[s.summaryAmount, { color: moneyColor }]}>{formatMoney(total)}</Text>
            <Icon name="edit" size={18} color={c.faint} />
          </Tap>
          {showCategory && (
            <Tap
              highlight
              onPress={() => {
                setTarget(null);
                go('category');
              }}
              style={[s.summaryRow, s.summaryDivider]}>
              <EmojiTile emoji={category.icon} colorKey={cats.colorKey(category.id)} size={32} />
              <Text style={s.summaryCategory} numberOfLines={1}>
                {cats.fullName(category.id)}
              </Text>
              {parts.length > 0 && <Text style={s.partSum}>{formatMoney(rest)}</Text>}
              <Icon name="edit" size={18} color={c.faint} />
            </Tap>
          )}
          {parts.map((p, i) =>
            p.categoryId == null ? (
              // the part whose category is being picked right now
              i === target && partSums[i] > 0 && (
                <View key={i} style={[s.summaryRow, s.summaryDivider]}>
                  <Text style={s.splitText}>{t('add.needCategory')}</Text>
                  <Text style={s.partSum}>{formatMoney(partSums[i])}</Text>
                </View>
              )
            ) : (
              <Tap
                key={i}
                highlight
                onPress={() => {
                  setTarget(i);
                  go('amount');
                }}
                style={[s.summaryRow, s.summaryDivider]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <Text style={s.summaryCategory} numberOfLines={1}>
                  {cats.fullName(p.categoryId)}
                </Text>
                <Text style={s.partSum}>{formatMoney(partSums[i])}</Text>
                <IconButton icon="close" size={18} color={c.faint} onPress={() => removePart(i)} label={t('common.delete')} />
              </Tap>
            ),
          )}
          {step === 'details' && showCategory && total > 0 && (
            <Tap highlight onPress={split} style={[s.summaryRow, s.summaryDivider]}>
              <Icon name="add" size={20} color={c.muted} />
              <Text style={s.splitText}>{t('add.split')}</Text>
            </Tap>
          )}
        </ScrollView>
      )}

      <Animated.View style={[s.bottom, step !== 'amount' && s.bottomShrink, lift]}>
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
            note={note}
            onNote={setNote}
            store={store}
            onStore={setStore}
            categoryId={categoryId}
            occurredAt={occurredAt}
            onDate={setOccurredAt}
            autoFocus={focusNote}
            onSubmit={save}
          />
        )}
        {problem && (
          <Animated.Text entering={FadeIn} style={s.problem}>
            {problem}
          </Animated.Text>
        )}
        {/* always in place, also while a part is entered: the keypad must not jump under the thumb */}
        <Button
          title={t('common.save')}
          variant="primary"
          onPress={save}
          style={[{ marginTop: 8 }, !ready && { opacity: 0.4 }]}
        />
      </Animated.View>
    </View>
  );
}

type Tile = { key: string; id: number; icon: string; label: string; active: boolean; more: boolean; onPress: () => void };

/** Frequent picks on top, then sections; a section with subcategories opens in place, "back" sits at the bottom. */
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
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 4 }}>
        {openRoot == null && frequent.length > 0 && (
          <>
            <Text style={s.sectionLabel}>{t('add.frequent')}</Text>
            <View style={s.grid}>
              {frequent.map((cid) => (
                <CategoryTile
                  key={`f${cid}`}
                  tile={{
                    key: `f${cid}`,
                    id: cid,
                    icon: cats.icon(cid),
                    label: cats.fullName(cid),
                    active: categoryId === cid,
                    more: false,
                    onPress: () => onPick(cid),
                  }}
                />
              ))}
            </View>
            <View style={s.gridDivider} />
          </>
        )}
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
  return (
    <View style={s.tileWrap}>
      <Tap onPress={tile.onPress} highlight style={[s.tile, tile.active && s.tileActive]}>
        <Text style={s.tileIcon}>{tile.icon}</Text>
        <Text style={[s.tileText, tile.active && { color: c.text }]} numberOfLines={2}>
          {tile.label}
        </Text>
        {tile.more && <View style={s.moreDot} />}
      </Tap>
    </View>
  );
}

/** Comment (optional) with suggestions from past comments and #tags, and the date. */
function DetailsPanel({
  note,
  onNote,
  store,
  onStore,
  categoryId,
  occurredAt,
  onDate,
  autoFocus,
  onSubmit,
}: {
  note: string;
  onNote: (v: string) => void;
  store: string;
  onStore: (v: string) => void;
  categoryId: number | null;
  occurredAt: string;
  onDate: (v: string) => void;
  autoFocus: boolean;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const history = useDbQuery(noteHistory, ['transactions', 'items']);
  const tagged = useDbQuery(taggedNotes, ['transactions']);
  const stores = useDbQuery(storeNames, ['transactions']);
  // suggestions follow the field being typed in: comments and #tags, or store names
  const [field, setField] = useState<'note' | 'store'>('note');

  const tagQuery = typedTag(note);
  const storeQuery = store.trim().toLowerCase();
  const chips =
    field === 'store'
      ? stores
          .filter((n) => n.toLowerCase() !== storeQuery && n.toLowerCase().includes(storeQuery))
          .slice(0, 8)
          .map((n) => ({ label: n, apply: () => onStore(n) }))
      : tagQuery != null
      ? suggestTags(tagged, tagQuery, 8).map((tag) => ({ label: `#${tag}`, apply: () => onNote(completeTag(note, tag)) }))
      : suggestNotes(history, { query: note, categoryId, limit: 6 }).map((n) => ({ label: n, apply: () => onNote(n) }));

  const [today] = useState(() => new Date());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const date = fromLocalIso(occurredAt);
  const setDay = (d: Date) => {
    const next = new Date(date);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    onDate(toLocalIso(next));
  };
  const shiftDay = (delta: number) => setDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta));

  return (
    <View style={{ gap: 10 }}>
      <View style={s.dateRow}>
        <DateChip label={t('add.today')} active={isSameDay(date, today)} onPress={() => setDay(today)} />
        <DateChip label={t('add.yesterday')} active={isSameDay(date, yesterday)} onPress={() => setDay(yesterday)} />
        <View style={s.dateShift}>
          <IconButton icon="chevronLeft" size={20} color={c.muted} onPress={() => shiftDay(-1)} />
          <Text style={s.dateText}>{formatDay(occurredAt)}</Text>
          <IconButton icon="chevronRight" size={20} color={c.muted} onPress={() => shiftDay(1)} />
        </View>
      </View>
      <TextInput
        value={note}
        onChangeText={onNote}
        autoFocus={autoFocus}
        placeholder={t('add.notePlaceholder')}
        placeholderTextColor={c.faint}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={onSubmit}
        onFocus={() => setField('note')}
        style={s.note}
      />
      <TextInput
        value={store}
        onChangeText={onStore}
        placeholder={t('add.storePlaceholder')}
        placeholderTextColor={c.faint}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={onSubmit}
        onFocus={() => setField('store')}
        style={s.note}
      />
      {chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={s.chips}>
          {chips.map((chip) => (
            <Tap key={chip.label} onPress={chip.apply} scaleTo={0.95} style={s.suggestion}>
              <Text style={s.suggestionText} numberOfLines={1}>
                {chip.label}
              </Text>
            </Tap>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function DateChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const s = useStyles();
  return (
    <Tap onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    top: { paddingHorizontal: 16, paddingTop: 8 },
    amountBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    preview: { ...t.lead, color: c.muted, fontVariant: ['tabular-nums'], marginTop: 2 },
    // the summary takes the free space above the bottom panel and scrolls when a split purchase has many parts
    summaryScroll: { flex: 1, marginTop: 12 },
    summary: { marginHorizontal: 16, backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    partSum: { ...t.body, color: c.text, fontVariant: ['tabular-nums'] },
    partCaption: { ...t.subhead, color: c.muted, marginBottom: 6 },
    splitText: { ...t.body, color: c.muted, flex: 1 },
    summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    summaryDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    summaryAmount: { ...t.title, flex: 1, fontVariant: ['tabular-nums'] },
    summaryCategory: { ...t.body, color: c.text, flex: 1 },
    bottom: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    // the category grid may be taller than the room left: it scrolls instead of pushing Save off screen
    bottomShrink: { flexShrink: 1 },
    sectionLabel: { ...t.footnote, color: c.muted, marginHorizontal: 4, marginBottom: 4, marginTop: 2 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    gridDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: 6, marginHorizontal: 4 },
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
    tileText: { ...t.micro, color: c.muted, textAlign: 'center' },
    moreDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: c.faint },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: c.surface },
    chipActive: { backgroundColor: c.text },
    chipText: { ...t.subhead, fontWeight: '500', color: c.text },
    chipTextActive: { color: c.bg },
    dateShift: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    dateText: { ...t.subhead, color: c.text },
    note: {
      backgroundColor: c.surface,
      color: c.text,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      ...t.body,
    },
    chips: { gap: 6 },
    suggestion: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: c.surfaceAlt, maxWidth: 240 },
    suggestionText: { ...t.subhead, color: c.text },
    problem: { ...t.subhead, color: c.danger, textAlign: 'center', marginTop: 6 },
  }),
);
