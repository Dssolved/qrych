import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarSheet } from '@/components/CalendarSheet';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { PillField } from '@/components/entry/PillField';
import { TagField } from '@/components/entry/TagField';
import { Icon } from '@/components/Icon';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { ReceiptTile } from '@/components/ReceiptIcon';
import { SplitPicker } from '@/components/SplitPicker';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton, Toggle } from '@/components/ui';
import { deleteSplit, getTransaction, saveManual, saveSplit, splitChildren, splitLines, storeUses } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { useLocale } from '@/i18n';
import { formatDateTime, fromLocalIso, toLocalIso, withDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { withDraftTag } from '@/lib/notes';
import { openScreen } from '@/lib/nav';
import { removeDraftLine, resetDraft, useDraftLines } from '@/lib/splitDraft';
import { suggestStores } from '@/lib/stores';
import { makeStyles, usePalette } from '@/lib/theme';

/** What the form starts from: a saved split, or a new one, possibly around an existing operation. */
function loadForm(id: number | undefined, from: string | undefined) {
  const saved = id != null ? getTransaction(id) : undefined;
  const source = from ? getTransaction(Number(from)) : undefined;
  const now = toLocalIso(new Date());
  return {
    title: saved?.title ?? '',
    // the moment of creating it, unless the operation it grows from is from another month: a split holds one
    occurredAt: saved?.occurredAt ?? (source && source.occurredAt.slice(0, 7) !== now.slice(0, 7) ? source.occurredAt : now),
    note: saved?.note ?? '',
    tags: saved?.tags ?? [],
    places: saved?.places ?? [],
    existing: saved ? splitChildren(saved.id) : source ? [source.id] : [],
  };
}

/**
 * A split: a named group of operations, new ones and ones already in the list. Nothing here reaches the
 * database before Save: new operations wait in splitDraft, existing ones are only ids until then.
 */
export default function SplitScreen() {
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const savedId = params.id === 'new' ? undefined : Number(params.id);
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  const [initial] = useState(() => loadForm(savedId, params.from));
  const [title, setTitle] = useState(initial.title);
  const [occurredAt, setOccurredAt] = useState(initial.occurredAt);
  const [note, setNote] = useState(initial.note);
  const [tags, setTags] = useState(initial.tags);
  const [tagDraft, setTagDraft] = useState('');
  const [existing, setExisting] = useState(initial.existing);
  // places: of the operations, plus what was typed here, minus what was removed here
  const [ownPlaces, setOwnPlaces] = useState(initial.places);
  const [removedPlaces, setRemovedPlaces] = useState<string[]>([]);
  const [problem, setProblem] = useState<string>();
  const [ask, setAsk] = useState<'save' | 'single' | null>(null);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deleteOperations, setDeleteOperations] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);

  const drafts = useDraftLines();
  useEffect(() => {
    resetDraft();
    return resetDraft;
  }, []);

  const lines = useDbQuery(() => splitLines(existing), ['transactions', 'items'], existing.join());
  const places = [
    ...new Set(
      [...ownPlaces, ...lines.map((l) => l.storeName), ...drafts.map((d) => d.input.store)]
        .map((p) => p?.trim() ?? '')
        .filter((p) => p && !removedPlaces.includes(p)),
    ),
  ];
  const known = useDbQuery(storeUses, ['transactions', 'items']);
  const count = lines.length + drafts.length;
  const total = lines.reduce((sum, l) => sum + l.total, 0) + drafts.reduce((sum, d) => sum + d.input.amount, 0);

  // an operation opened from here and deleted may have dissolved the split
  const leaving = useRef(false);
  const parent = useDbQuery(() => (savedId != null ? getTransaction(savedId) : undefined), ['transactions'], savedId ?? 0);
  const gone = savedId != null && !parent;
  useEffect(() => {
    if (gone && !leaving.current) {
      leaving.current = true;
      router.back();
    }
  }, [gone]);

  const snapshot = JSON.stringify([title.trim(), occurredAt, note.trim(), tags, tagDraft.trim(), lines.map((l) => l.id), drafts.length, places]);
  const [cleanSnapshot, setCleanSnapshot] = useState<string | null>(null);
  // the first render with the operations loaded is the clean state
  if (cleanSnapshot === null) setCleanSnapshot(snapshot);
  const dirty = cleanSnapshot !== null && cleanSnapshot !== snapshot;

  const leave = () => {
    leaving.current = true;
    Keyboard.dismiss();
    router.back();
  };

  const save = () => {
    const month = occurredAt.slice(0, 7);
    const dates = [...lines.map((l) => l.occurredAt), ...drafts.map((d) => d.input.occurredAt)];
    const missing = !title.trim()
      ? t('split.needName')
      : count < 2
        ? t('split.needTwo')
        : dates.some((d) => d.slice(0, 7) !== month)
          ? t('split.oneMonth')
          : null;
    if (missing) return setProblem(missing);
    saveSplit({
      id: savedId,
      title,
      occurredAt,
      note,
      tags: withDraftTag(tags, tagDraft),
      places,
      existingIds: lines.map((l) => l.id),
      newLines: drafts.map((d) => d.input),
    });
    leave();
  };

  /** Nothing to lose leaves at once; fewer than two operations is no split; the rest is asked. */
  const goBack = () => {
    if (ask || deleteAsk || picking || pickingDate) return;
    if (!dirty) return leave();
    if (savedId == null && lines.length === 0 && drafts.length === 1) return setAsk('single');
    if (savedId == null && count < 2) return leave();
    setAsk('save');
  };
  const edgeSwipe = useEdgeSwipeBack(goBack);
  const onSystemBack = useEffectEvent(() => {
    goBack();
    return true;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onSystemBack());
    return () => sub.remove();
  }, []);

  const afterSheet = (fn: () => void) => {
    setAsk(null);
    setDeleteAsk(false);
    setTimeout(fn, SHEET_CLOSE_MS);
  };

  const removeLine = (id: number) => setExisting((ids) => ids.filter((x) => x !== id));

  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      <Stack.Screen
        options={{
          title: t('split.title'),
          gestureEnabled: false,
          headerBackVisible: false,
          headerLeft: () => <IconButton icon="chevronLeft" onPress={goBack} label={t('common.back')} />,
          headerRight: savedId != null ? () => <IconButton icon="trash" color={c.danger} onPress={() => setDeleteAsk(true)} label={t('common.delete')} /> : undefined,
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Text style={s.total}>{formatMoney(total)}</Text>

        <Card style={s.form}>
          <TextInput
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setProblem(undefined);
            }}
            placeholder={t('split.name')}
            placeholderTextColor={c.faint}
            style={s.titleInput}
            returnKeyType="done"
          />
          <Pressable onPress={() => setPickingDate(true)} style={[s.formRow, s.divider]} accessibilityLabel={t('split.date')}>
            <Icon name="calendar" size={20} color={c.muted} />
            <Text style={s.formText}>{formatDateTime(occurredAt, loc)}</Text>
            <Icon name="chevronRight" size={20} color={c.faint} />
          </Pressable>
          <View style={[s.formRow, s.divider]}>
            <Icon name="note" size={20} color={c.muted} />
            <TextInput value={note} onChangeText={setNote} placeholder={t('split.note')} placeholderTextColor={c.faint} style={s.formInput} />
          </View>
          <View style={s.divider}>
            <TagField tags={tags} onChange={setTags} draft={tagDraft} onDraft={setTagDraft} />
          </View>
          <View style={s.divider}>
            <PillField
              icon="place"
              values={places}
              onChange={(next) => {
                setOwnPlaces(next);
                setRemovedPlaces((list) => [...list.filter((p) => !next.includes(p)), ...places.filter((p) => !next.includes(p))]);
              }}
              placeholder={t('split.places')}
              normalize={(raw) => raw.replace(/,+$/, '').trim()}
              separator={/,$/}
              suggest={(query) => suggestStores(known, { query, categoryId: null, limit: 8 })}
            />
          </View>
        </Card>

        <Text style={s.section}>{t('split.operations')}</Text>
        {count > 0 && (
          <Card style={s.lines}>
            {lines.map((line, i) => (
              <LineRow
                key={`e${line.id}`}
                first={i === 0}
                receipt={line.source === 'qr'}
                categoryId={line.categoryId}
                note={line.note}
                store={line.storeName}
                amount={line.total}
                onPress={() => openScreen(`/transaction/${line.id}`)}
                onRemove={() => removeLine(line.id)}
              />
            ))}
            {drafts.map((draft, i) => (
              <LineRow
                key={`d${draft.key}`}
                first={lines.length === 0 && i === 0}
                receipt={false}
                categoryId={draft.input.categoryId}
                note={draft.input.note}
                store={draft.input.store}
                amount={draft.input.amount}
                onPress={() => openScreen({ pathname: '/add', params: { line: String(draft.key) } })}
                onRemove={() => removeDraftLine(draft.key)}
              />
            ))}
          </Card>
        )}
        <View style={s.addRow}>
          <Button title={t('split.addNew')} icon="add" style={s.addButton} onPress={() => openScreen({ pathname: '/add', params: { line: 'new', date: occurredAt } })} />
          <Button title={t('split.addExisting')} icon="category" style={s.addButton} onPress={() => setPicking(true)} />
        </View>
      </ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + 8 }]}>
        {problem && <Text style={s.problem}>{problem}</Text>}
        <Button title={t('common.save')} variant="primary" onPress={save} disabled={count < 2} />
      </View>

      <CalendarSheet
        visible={pickingDate}
        value={fromLocalIso(occurredAt)}
        onClose={() => setPickingDate(false)}
        onPick={(day) => {
          setOccurredAt(withDay(occurredAt, day));
          setProblem(undefined);
          setPickingDate(false);
        }}
      />
      {picking && (
        <SplitPicker
          day={occurredAt}
          except={existing}
          onClose={() => setPicking(false)}
          onAdd={(ids) => {
            setExisting((list) => [...list, ...ids]);
            setProblem(undefined);
            setPicking(false);
          }}
        />
      )}
      <ConfirmSheet
        visible={ask === 'save'}
        title={t('split.askTitle')}
        lines={[t('split.askText')]}
        confirm={t('common.save')}
        cancel={t('split.leave')}
        onClose={() => setAsk(null)}
        onCancel={() => afterSheet(leave)}
        onConfirm={() => afterSheet(save)}
      />
      <ConfirmSheet
        visible={ask === 'single'}
        title={t('split.singleTitle')}
        lines={[t('split.singleText')]}
        confirm={t('split.saveSingle')}
        cancel={t('split.leave')}
        onClose={() => setAsk(null)}
        onCancel={() => afterSheet(leave)}
        onConfirm={() =>
          afterSheet(() => {
            saveManual(drafts[0].input);
            leave();
          })
        }
      />
      <ConfirmSheet
        visible={deleteAsk}
        title={t('split.deleteTitle')}
        lines={[]}
        confirm={t('common.delete')}
        danger
        onClose={() => setDeleteAsk(false)}
        onConfirm={() =>
          afterSheet(() => {
            leaving.current = true;
            router.back();
            deleteSplit(savedId!, deleteOperations);
          })
        }>
        <Tap highlight onPress={() => setDeleteOperations(!deleteOperations)} accessibilityRole="switch" accessibilityState={{ checked: deleteOperations }} style={s.deleteOption}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.deleteTitle}>{t('split.deleteOperations', { n: count })}</Text>
            <Text style={s.hint}>{t(deleteOperations ? 'split.deleteOn' : 'split.deleteOff')}</Text>
          </View>
          <Toggle value={deleteOperations} />
        </Tap>
      </ConfirmSheet>
      <KeyboardHideButton />
    </View>
  );
}

function LineRow({
  first,
  receipt,
  categoryId,
  note,
  store,
  amount,
  onPress,
  onRemove,
}: {
  first: boolean;
  receipt: boolean;
  categoryId: number | null;
  note: string | null;
  store: string | null;
  amount: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const cats = useCategories();
  const details = [note, receipt ? null : store].filter(Boolean).join(' · ');
  return (
    <Tap highlight onPress={onPress} style={[s.line, !first && s.divider]}>
      {receipt ? (
        <ReceiptTile colorKey={cats.colorKey(categoryId)} size={36} />
      ) : (
        <EmojiTile emoji={cats.icon(categoryId)} colorKey={cats.colorKey(categoryId)} size={36} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.lineName} numberOfLines={1}>
          {receipt ? (store ?? cats.fullName(categoryId)) : cats.fullName(categoryId)}
        </Text>
        {!!details && (
          <Text style={s.lineMeta} numberOfLines={1}>
            {details}
          </Text>
        )}
      </View>
      <Text style={s.lineSum}>{formatMoney(amount)}</Text>
      <IconButton icon="close" size={18} color={c.faint} onPress={onRemove} label={t('common.delete')} />
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 24 },
    total: { ...t.display, color: c.text, textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: 8 },
    form: { padding: 0, paddingHorizontal: 14, overflow: 'hidden' },
    titleInput: { ...t.title, color: c.text, paddingVertical: 14 },
    formRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    formText: { ...t.body, color: c.text, flex: 1 },
    formInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    section: { ...t.subhead, fontWeight: '600', color: c.muted, marginTop: 4 },
    lines: { padding: 0, overflow: 'hidden' },
    line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 4, paddingVertical: 8 },
    lineName: { ...t.callout, fontWeight: '500', color: c.text },
    lineMeta: { ...t.caption, color: c.muted },
    lineSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    addRow: { flexDirection: 'row', gap: 8 },
    addButton: { flex: 1 },
    footer: { paddingHorizontal: 16, paddingTop: 8, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, backgroundColor: c.bg },
    problem: { ...t.subhead, color: c.danger, textAlign: 'center' },
    deleteOption: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 14, padding: 14, overflow: 'hidden' },
    deleteTitle: { ...t.callout, fontWeight: '600', color: c.text },
    hint: { ...t.footnote, color: c.muted },
  }),
);
