import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Keypad } from '@/components/Keypad';
import { Tap } from '@/components/Tap';
import { Button, IconButton, Segmented } from '@/components/ui';
import { getItems, getTransaction, saveManual } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { evaluate, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { formatDay, fromLocalIso, isSameDay, toLocalIso } from '@/lib/dates';
import { formatMoney, toTiyn } from '@/lib/money';
import { usePerfMount } from '@/lib/perf';
import { makeStyles, usePalette } from '@/lib/theme';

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

const ease = LinearTransition.duration(220);

type Tile = {
  type: 'root' | 'back' | 'whole' | 'child';
  id: number;
  icon: string;
  label: string;
  active: boolean;
  /** has subcategories */
  more: boolean;
};

export default function AddScreen() {
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const id = idParam ? Number(idParam) : undefined;
  usePerfMount('add screen', 'add');
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const noteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [init] = useState(() => loadInitial(id));
  const [kind, setKind] = useState<Kind>(init.kind);
  const [expr, setExpr] = useState(init.expr);
  const [categoryId, setCategoryId] = useState<number | null>(init.categoryId);
  const [note, setNote] = useState(init.note);
  const [occurredAt, setOccurredAt] = useState(init.occurredAt);
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();

  const value = evaluate(expr);
  const tiyn = value != null ? toTiyn(value) : 0;
  const category = categoryId != null ? cats.byId.get(categoryId) : undefined;
  const selectedRoot = categoryId != null ? cats.rootOf(categoryId)?.id : undefined;
  const amountColor = !expr ? c.faint : kind === 'income' ? c.income : c.expense;

  const [today] = useState(() => new Date());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const date = fromLocalIso(occurredAt);
  const setDay = (d: Date) => {
    const next = new Date(date);
    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    setOccurredAt(toLocalIso(next));
  };
  const shiftDay = (delta: number) => setDay(new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta));

  // leaving the note field: drop the caret so it doesn't look like typing goes there
  const leaveNote = () => {
    noteRef.current?.blur();
    Keyboard.dismiss();
  };

  const pick = (cid: number) => {
    leaveNote();
    setProblem(undefined);
    setCategoryId(cid);
    setOpenRoot(null);
  };

  const onTile = (tile: Tile) => {
    if (tile.type === 'back') return setOpenRoot(null);
    if (tile.type === 'root' && cats.children(tile.id).length) {
      leaveNote();
      return setOpenRoot(tile.id);
    }
    pick(tile.id);
  };

  const save = () => {
    if (tiyn <= 0) return setProblem(t('add.needAmount'));
    if (!category || category.kind !== kind) return setProblem(t('add.needCategory'));
    saveManual({ kind, amount: tiyn, categoryId: category.id, note, occurredAt }, id);
    router.back();
  };

  // the grid shows top-level categories, or one section drilled into: back, whole section, subcategories
  const tiles: Tile[] =
    openRoot == null
      ? cats.roots(kind).map((root) => {
          const active = selectedRoot === root.id;
          const sub = active && categoryId !== root.id;
          return {
            type: 'root',
            id: root.id,
            icon: sub ? cats.icon(categoryId) : root.icon,
            label: sub ? cats.name(categoryId) : cats.name(root.id),
            active,
            more: cats.children(root.id).length > 0,
          };
        })
      : [
          { type: 'back', id: openRoot, icon: '‹', label: cats.name(openRoot), active: false, more: false },
          {
            type: 'whole',
            id: openRoot,
            icon: cats.icon(openRoot),
            label: t('picker.whole'),
            active: categoryId === openRoot,
            more: false,
          },
          ...cats.children(openRoot).map(
            (ch): Tile => ({
              type: 'child',
              id: ch.id,
              icon: ch.icon,
              label: cats.name(ch.id),
              active: categoryId === ch.id,
              more: false,
            }),
          ),
        ];

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: id ? t('add.edit') : t('add.new') }} />
      <View style={s.top}>
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k);
            setOpenRoot(null);
            if (category && category.kind !== k) setCategoryId(null);
          }}
          options={[
            { value: 'expense', label: t('tx.expense'), color: c.expense },
            { value: 'income', label: t('tx.income'), color: c.income },
          ]}
        />
        <View style={s.amountBox}>
          <View style={s.amountRow}>
            <Text style={[s.amount, { color: amountColor }]} numberOfLines={1} adjustsFontSizeToFit>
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
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.middle} keyboardShouldPersistTaps="handled">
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
          ref={noteRef}
          value={note}
          onChangeText={setNote}
          placeholder={t('add.notePlaceholder')}
          placeholderTextColor={c.faint}
          returnKeyType="done"
          style={s.note}
        />

        {/* tiles fade in when drilling into a section, not all at once when the screen opens */}
        <LayoutAnimationConfig skipEntering>
        <Animated.View layout={ease} style={s.grid}>
          {tiles.map((tile) => (
            <Animated.View
              key={`${tile.type}${tile.id}`}
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(100)}
              layout={ease}
              style={s.tileWrap}>
              <Tap
                onPress={() => onTile(tile)}
                highlight
                style={[s.tile, tile.active && s.tileActive, tile.type === 'back' && s.tileBack]}>
                <Text style={[s.tileIcon, tile.type === 'back' && { color: c.muted, fontSize: 30, lineHeight: 32 }]}>
                  {tile.icon}
                </Text>
                <Text style={[s.tileText, tile.active && { color: c.text }]} numberOfLines={2}>
                  {tile.label}
                </Text>
                {tile.more && <View style={s.moreDot} />}
              </Tap>
            </Animated.View>
          ))}
        </Animated.View>
        </LayoutAnimationConfig>
      </ScrollView>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 8 }]}>
        <Keypad
          value={expr}
          onChange={(v) => {
            leaveNote();
            setProblem(undefined);
            setExpr(v);
          }}
        />
        {problem && (
          <Animated.Text entering={FadeIn} style={s.problem}>
            {problem}
          </Animated.Text>
        )}
        <Button title={t('common.save')} variant="primary" onPress={save} style={{ marginTop: 8 }} />
      </View>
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
    amountBox: { alignItems: 'center', paddingVertical: 10, minHeight: 92, justifyContent: 'center' },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    preview: { ...t.lead, color: c.muted, fontVariant: ['tabular-nums'], marginTop: 2 },
    middle: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
    tileWrap: { width: '25%', padding: 4 },
    tile: {
      aspectRatio: 0.95,
      borderRadius: 16,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 4,
      gap: 4,
      borderWidth: 1.5,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    tileActive: { borderColor: c.accent, backgroundColor: c.surfaceAlt },
    tileBack: { backgroundColor: c.surfaceAlt },
    tileIcon: { fontSize: 24 },
    tileText: { ...t.micro, color: c.muted, textAlign: 'center' },
    moreDot: { position: 'absolute', top: 8, right: 8, width: 5, height: 5, borderRadius: 3, backgroundColor: c.faint },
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
      paddingVertical: 10,
      ...t.callout,
    },
    bottom: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    problem: { ...t.subhead, color: c.danger, textAlign: 'center', marginTop: 6 },
  }),
);
