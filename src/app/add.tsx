import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Keypad } from '@/components/Keypad';
import { Tap } from '@/components/Tap';
import { Button, EmojiTile, IconButton, Segmented } from '@/components/ui';
import { frequentCategories, getItems, getTransaction, noteHistory, saveManual, taggedNotes } from '@/db/repo';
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

function loadInitial(id?: number) {
  const tx = id ? getTransaction(id) : undefined;
  const item = id ? getItems(id)[0] : undefined;
  return {
    kind: tx?.kind ?? ('expense' as Kind),
    expr: tx ? toExpression(tx.total / 100) : '',
    categoryId: item?.categoryId ?? null,
    note: tx?.note ?? '',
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
  // editing opens on the filled-in summary; a new entry starts with the amount
  const firstStep: Step = id ? 'details' : 'amount';
  const [step, setStep] = useState<Step>(firstStep);
  const [kind, setKind] = useState<Kind>(init.kind);
  const [expr, setExpr] = useState(init.expr);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [note, setNote] = useState(init.note);
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  // the comment gets the keyboard right after a category is picked, not when editing opens
  const [focusNote, setFocusNote] = useState(false);
  const [problem, setProblem] = useState<string>();

  const value = evaluate(expr);
  const tiyn = value != null ? toTiyn(value) : 0;
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const ready = tiyn > 0 && !!category && category.kind === kind;
  const moneyColor = kind === 'income' ? c.income : c.expense;

  const go = (next: Step) => {
    setProblem(undefined);
    setOpenRoot(null);
    setFocusNote(false);
    setStep(next);
  };

  // system back walks the steps back before closing the screen
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 'category' && openRoot != null) {
        setOpenRoot(null);
        return true;
      }
      if (step === firstStep) return false;
      go(firstStep === 'details' ? 'details' : step === 'details' ? 'category' : 'amount');
      return true;
    });
    return () => sub.remove();
  }, [step, openRoot, firstStep]);

  const enterAmount = () => {
    if (tiyn <= 0) return setProblem(t('add.needAmount'));
    go(category && category.kind === kind ? 'details' : 'category');
  };

  const pick = (cid: number) => {
    setCategoryId(cid);
    go('details');
    setFocusNote(true);
  };

  // a double tap on Save must not store the entry twice (and go back two screens)
  const saved = useRef(false);
  const save = () => {
    if (saved.current) return;
    if (tiyn <= 0) return setProblem(t('add.needAmount'));
    if (!ready) return setProblem(t('add.needCategory'));
    saved.current = true;
    saveManual({ kind, amount: tiyn, categoryId: category!.id, note, occurredAt }, id);
    router.back();
  };

  // the bottom panel rides above the system keyboard (comment step)
  const keyboard = useAnimatedKeyboard();
  const bottomPad = insets.bottom + 8;
  const lift = useAnimatedStyle(() => {
    const kb = keyboard.height.get();
    return { paddingBottom: kb > 0 ? kb + 8 : bottomPad };
  });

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
          <View style={s.amountRow}>
            <Text style={[s.amount, { color: expr ? moneyColor : c.faint }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatExpression(expr)}
            </Text>
            <Text style={s.currency}>₸</Text>
          </View>
          {hasOperator(expr) && (
            <Animated.Text entering={FadeIn.duration(150)} style={s.preview}>
              = {value != null ? formatMoney(tiyn) : '…'}
            </Animated.Text>
          )}
        </View>
      ) : (
        <View style={s.summary}>
          <Tap highlight onPress={() => go('amount')} style={s.summaryRow}>
            <Text style={[s.summaryAmount, { color: moneyColor }]}>{formatMoney(tiyn)}</Text>
            <Icon name="edit" size={18} color={c.faint} />
          </Tap>
          {category && category.kind === kind && (
            <Tap highlight onPress={() => go('category')} style={[s.summaryRow, s.summaryDivider]}>
              <EmojiTile emoji={category.icon} colorKey={cats.colorKey(category.id)} size={32} />
              <Text style={s.summaryCategory} numberOfLines={1}>
                {cats.fullName(category.id)}
              </Text>
              <Icon name="edit" size={18} color={c.faint} />
            </Tap>
          )}
        </View>
      )}

      {step !== 'amount' && <View style={{ flex: 1 }} />}

      <Animated.View style={[s.bottom, step !== 'amount' && s.bottomShrink, lift]}>
        {step === 'amount' && (
          <Keypad
            value={expr}
            onChange={(v) => {
              setProblem(undefined);
              setExpr(v);
            }}
            onEnter={enterAmount}
          />
        )}
        {step === 'category' && (
          <CategoryPanel kind={kind} categoryId={categoryId} openRoot={openRoot} onOpen={setOpenRoot} onPick={pick} />
        )}
        {step === 'details' && (
          <DetailsPanel
            note={note}
            onNote={setNote}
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
  categoryId,
  occurredAt,
  onDate,
  autoFocus,
  onSubmit,
}: {
  note: string;
  onNote: (v: string) => void;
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

  const tagQuery = typedTag(note);
  const chips =
    tagQuery != null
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
    summary: { marginHorizontal: 16, marginTop: 12, backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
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
