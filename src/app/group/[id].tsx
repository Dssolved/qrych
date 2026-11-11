import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { CalendarSheet } from '@/components/CalendarSheet';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { DeleteOperationsOption } from '@/components/DeleteOperationsOption';
import { PillField } from '@/components/entry/PillField';
import { KeyboardSuggestions, type SuggestionChip } from '@/components/entry/Suggestions';
import { TagField } from '@/components/entry/TagField';
import { Icon } from '@/components/Icon';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { OperationRow } from '@/components/OperationRow';
import { GroupPicker } from '@/components/GroupPicker';
import { Button, Card, IconButton } from '@/components/ui';
import { Tap } from '@/components/Tap';
import { applyGroupTags, deleteGroup, forgetGroupTagsDraft, getTransaction, operationsTags, saveManual, saveGroup, groupChildren, groupLines, type GroupTagsSnapshot } from '@/db/repo';
import type { TxSource } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { useKnownPlaces } from '@/hooks/useKnownValues';
import { useLocale } from '@/i18n';
import { formatDateTime, fromLocalIso, toLocalIso, withDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { unionTags, withDraftTag } from '@/lib/notes';
import { openScreen } from '@/lib/nav';
import { removeDraftLine, resetDraft, retagDraftLines, useDraftLines } from '@/lib/groupDraft';
import { suggestStores, SUGGESTIONS_LIMIT } from '@/lib/stores';
import { makeStyles, usePalette } from '@/lib/theme';

/** What the form starts from: a saved group, or a new one, possibly around an existing operation. */
function loadForm(id: number | undefined, from: string | undefined) {
  const saved = id != null ? getTransaction(id) : undefined;
  const source = from ? getTransaction(Number(from)) : undefined;
  const now = toLocalIso(new Date());
  const existing = saved ? groupChildren(saved.id) : source ? [source.id] : [];
  return {
    title: saved?.title ?? '',
    // the moment of creating it, unless the operation it grows from is from another month: a group holds one
    occurredAt: saved?.occurredAt ?? (source && source.occurredAt.slice(0, 7) !== now.slice(0, 7) ? source.occurredAt : now),
    note: saved?.note ?? '',
    // a group has no tags of its own: these are its operations', and a change goes on all of them
    tags: operationsTags(existing),
    places: saved?.places ?? [],
    existing,
  };
}

/**
 * A group: a named group of operations, new ones and ones already in the list. Nothing here reaches the
 * database before Save: new operations wait in groupDraft, existing ones are only ids until then.
 */
export default function GroupScreen() {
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
  const [placeDraft, setPlaceDraft] = useState('');
  // the form can grow past the keyboard: on iOS the suggestions stay right above it
  const [chips, setChips] = useState<SuggestionChip[]>([]);
  const chipsAbove = Platform.OS === 'ios' ? setChips : undefined;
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
  // the new operations may come from the add screen's group mode: they stay, and go when this screen does
  useEffect(() => resetDraft, []);

  // the group's tags show on its operations at once; not saving takes them off again
  const added = tags.filter((tag) => !initial.tags.includes(tag));
  const removed = initial.tags.filter((tag) => !tags.includes(tag));
  const tagSnapshot = useRef<GroupTagsSnapshot>(new Map());
  const saved = useRef(false);
  const existingKey = existing.join();
  const addedKey = added.join();
  const removedKey = removed.join();
  useEffect(() => {
    applyGroupTags(tagSnapshot.current, existing, added, removed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingKey, addedKey, removedKey]);
  useEffect(() => {
    retagDraftLines((own) => unionTags([own.filter((tag) => !removed.includes(tag)), added]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, addedKey, removedKey]);
  useEffect(() => {
    const snapshot = tagSnapshot.current;
    return () => {
      if (!saved.current) applyGroupTags(snapshot, [], [], []);
    };
  }, []);

  const lines = useDbQuery(() => groupLines(existing), ['transactions', 'items'], existing.join());
  const places = [
    ...new Set(
      [...ownPlaces, ...lines.map((l) => l.storeName), ...drafts.map((d) => d.input.store)]
        .map((p) => p?.trim() ?? '')
        .filter((p) => p && !removedPlaces.includes(p)),
    ),
  ];
  const known = useKnownPlaces();
  const count = lines.length + drafts.length;
  const total = lines.reduce((sum, l) => sum + l.total, 0) + drafts.reduce((sum, d) => sum + d.input.amount, 0);

  // an operation opened from here and deleted may have dissolved the group
  const leaving = useRef(false);
  const parent = useDbQuery(() => (savedId != null ? getTransaction(savedId) : undefined), ['transactions'], savedId ?? 0);
  const gone = savedId != null && !parent;
  useEffect(() => {
    if (gone && !leaving.current) {
      leaving.current = true;
      router.back();
    }
  }, [gone]);

  const snapshotWith = (newLines: number) =>
    JSON.stringify([title.trim(), occurredAt, note.trim(), tags, tagDraft.trim(), placeDraft.trim(), lines.map((l) => l.id), newLines, places]);
  const snapshot = snapshotWith(drafts.length);
  const [cleanSnapshot, setCleanSnapshot] = useState<string | null>(null);
  // the first render with the operations loaded is the clean state; operations brought from the add screen are not saved yet
  if (cleanSnapshot === null) setCleanSnapshot(snapshotWith(0));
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
      ? t('group.needName')
      : count < 2
        ? t('group.needTwo')
        : dates.some((d) => d.slice(0, 7) !== month)
          ? t('group.oneMonth')
          : null;
    if (missing) return setProblem(missing);
    const finalTags = withDraftTag(tags, tagDraft);
    saved.current = true;
    saveGroup({
      id: savedId,
      title,
      occurredAt,
      note,
      addTags: finalTags.filter((tag) => !initial.tags.includes(tag)),
      removeTags: initial.tags.filter((tag) => !finalTags.includes(tag)),
      places: placeDraft.trim() ? [...new Set([...places, placeDraft.trim()])] : places,
      existingIds: lines.map((l) => l.id),
      newLines: drafts.map((d) => d.input),
    });
    // saved: the tags are the operations' own now, nothing for the next start to put back
    forgetGroupTagsDraft();
    leave();
  };

  /** Nothing to lose leaves at once; fewer than two operations is no group; the rest is asked. */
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
          title: t('group.title'),
          gestureEnabled: false,
          headerBackVisible: false,
          headerLeft: () => <IconButton icon="chevronLeft" onPress={goBack} label={t('common.back')} />,
          headerRight: savedId != null ? () => <IconButton icon="trash" color={c.danger} onPress={() => setDeleteAsk(true)} label={t('common.delete')} /> : undefined,
        }}
      />
      <KeyboardScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Text style={s.total}>{formatMoney(total)}</Text>

        <Card style={s.form}>
          <TextInput
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setProblem(undefined);
            }}
            placeholder={t('group.name')}
            placeholderTextColor={c.faint}
            style={s.titleInput}
            returnKeyType="done"
          />
          <Tap highlight onPress={() => setPickingDate(true)} style={[s.formRow, s.divider]} accessibilityLabel={t('group.date')}>
            <Icon name="calendar" size={20} color={c.muted} />
            <Text style={s.formText}>{formatDateTime(occurredAt, loc)}</Text>
            <Icon name="chevronRight" size={20} color={c.faint} />
          </Tap>
          <View style={[s.formRow, s.divider]}>
            <Icon name="note" size={20} color={c.muted} />
            <TextInput value={note} onChangeText={setNote} placeholder={t('group.note')} placeholderTextColor={c.faint} style={s.formInput} />
          </View>
          <View style={s.divider}>
            <TagField tags={tags} onChange={setTags} draft={tagDraft} onDraft={setTagDraft} placeholder={t('group.tagsAll')} onChips={chipsAbove} />
          </View>
          <View style={s.divider}>
            <PillField
              icon="place"
              values={places}
              onChange={(next) => {
                setOwnPlaces(next);
                setRemovedPlaces((list) => [...list.filter((p) => !next.includes(p)), ...places.filter((p) => !next.includes(p))]);
              }}
              placeholder={t('group.places')}
              normalize={(raw) => raw.replace(/,+$/, '').trim()}
              separator={/,$/}
              suggest={(query) => suggestStores(known, { query, categoryId: null, limit: SUGGESTIONS_LIMIT })}
              draft={placeDraft}
              onDraft={setPlaceDraft}
              plain
              onChips={chipsAbove}
            />
          </View>
        </Card>

        <Text style={s.section}>{t('group.operations')}</Text>
        {count > 0 && (
          <Card style={s.lines}>
            {lines.map((line, i) => (
              <LineRow
                key={`e${line.id}`}
                first={i === 0}
                source={line.source}
                categoryId={line.categoryId}
                note={line.note}
                store={line.storeName}
                amount={line.total}
                onPress={() => openScreen({ pathname: '/transaction/[id]', params: { id: String(line.id), inGroup: '1' } })}
                onRemove={() => removeLine(line.id)}
              />
            ))}
            {drafts.map((draft, i) => (
              <LineRow
                key={`d${draft.key}`}
                first={lines.length === 0 && i === 0}
                source="manual"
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
          <Button title={t('group.addNew')} icon="add" style={s.addButton} onPress={() => openScreen({ pathname: '/add', params: { line: 'new', date: occurredAt } })} />
          <Button title={t('group.addExisting')} icon="category" style={s.addButton} onPress={() => setPicking(true)} />
        </View>
      </KeyboardScrollView>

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
      <GroupPicker
        visible={picking}
        day={occurredAt}
        except={existing}
        onClose={() => setPicking(false)}
        onAdd={(ids) => {
          setExisting((list) => [...list, ...ids]);
          setProblem(undefined);
          setPicking(false);
        }}
      />
      <ConfirmSheet
        visible={ask === 'save'}
        title={t('group.askTitle')}
        lines={[t('group.askText')]}
        confirm={t('common.save')}
        cancel={t('group.leave')}
        onClose={() => setAsk(null)}
        onCancel={() => afterSheet(leave)}
        onConfirm={() => afterSheet(save)}
      />
      <ConfirmSheet
        visible={ask === 'single'}
        title={t('group.singleTitle')}
        lines={[t('group.singleText')]}
        confirm={t('group.saveSingle')}
        cancel={t('group.leave')}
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
        title={t('group.deleteTitle')}
        lines={[]}
        confirm={t('common.delete')}
        danger
        onClose={() => setDeleteAsk(false)}
        onConfirm={() =>
          afterSheet(() => {
            leaving.current = true;
            router.back();
            deleteGroup(savedId!, deleteOperations);
          })
        }>
        <DeleteOperationsOption title={t('group.deleteOperations', { n: count })} hint={t(deleteOperations ? 'group.deleteOn' : 'group.deleteOff')} value={deleteOperations} onChange={setDeleteOperations} />
      </ConfirmSheet>
      <KeyboardSuggestions chips={chips} />
      <KeyboardHideButton />
    </View>
  );
}

function LineRow({
  first,
  source,
  categoryId,
  note,
  store,
  amount,
  onPress,
  onRemove,
}: {
  first: boolean;
  source: TxSource;
  categoryId: number | null;
  note: string | null;
  store: string | null;
  amount: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const cats = useCategories();
  const receipt = source === 'qr';
  return (
    <OperationRow
      source={source}
      categoryId={categoryId}
      name={receipt ? (store ?? cats.fullName(categoryId)) : cats.fullName(categoryId)}
      meta={[note, receipt ? null : store].filter(Boolean).join(' · ')}
      amount={formatMoney(amount)}
      divider={!first}
      onPress={onPress}
      trailing={<IconButton icon="close" size={18} color={c.faint} onPress={onRemove} label={t('common.delete')} />}
    />
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 24 },
    total: { ...t.display, color: c.expense, textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: 8 },
    form: { padding: 0, paddingHorizontal: 14, overflow: 'hidden' },
    titleInput: { ...t.title, color: c.text, paddingVertical: 14 },
    formRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    formText: { ...t.body, color: c.text, flex: 1 },
    formInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    section: { ...t.subhead, fontWeight: '600', color: c.muted, marginTop: 4 },
    lines: { padding: 0, overflow: 'hidden' },
    addRow: { flexDirection: 'row', gap: 8 },
    addButton: { flex: 1 },
    footer: { paddingHorizontal: 16, paddingTop: 8, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, backgroundColor: c.bg },
    problem: { ...t.subhead, color: c.danger, textAlign: 'center' },
  }),
);
