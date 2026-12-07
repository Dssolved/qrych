import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AccountPicker } from '@/components/AccountPicker';
import { CalendarSheet } from '@/components/CalendarSheet';
import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { listAccounts } from '@/db/accounts';
import { counterpartyUses, noteHistory } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useKnownPlaces } from '@/hooks/useKnownValues';
import { useLocale } from '@/i18n';
import { formatDate, formatDay, fromLocalIso, isSameDay, withDay } from '@/lib/dates';
import { suggestNotes } from '@/lib/notes';
import { suggestStores, SUGGESTIONS_LIMIT } from '@/lib/stores';
import { makeStyles, usePalette } from '@/lib/theme';

import { ROW_LAYOUT, Suggestions } from './Suggestions';
import { TagField } from './TagField';

/** which detail field is being typed in: suggestions follow it */
type Field = 'note' | 'store' | 'from' | 'tags' | null;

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
 * Date, comment (optional, with suggestions from past comments), tags, and where for an expense (places of
 * the picked category first) or who from for an income. Nothing opens the keyboard by itself: only a tap on a field.
 *
 * Typing (wave 13): while a field has the keyboard, the panel keeps only that field with its suggestions and one quiet
 * line «date · account» (a tap closes the keyboard) — the panel is as tall whatever else is filled in, and the amount
 * above keeps its size instead of riding over the kind switch. The keyboard put away by Back also ends it.
 */
export function DetailsPanel({
  income,
  note,
  onNote,
  store,
  onStore,
  counterparty,
  onCounterparty,
  tags,
  onTags,
  tagDraft,
  onTagDraft,
  categoryId,
  occurredAt,
  onDate,
  kind,
  accountId,
  onAccount,
  onSubmit,
}: {
  income: boolean;
  note: string;
  onNote: (v: string) => void;
  store: string;
  onStore: (v: string) => void;
  counterparty: string;
  onCounterparty: (v: string) => void;
  tags: string[];
  onTags: (v: string[]) => void;
  tagDraft: string;
  onTagDraft: (v: string) => void;
  categoryId: number | null;
  occurredAt: string;
  onDate: (v: string) => void;
  kind: 'expense' | 'income';
  accountId: number | null;
  onAccount: (id: number | null) => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const history = useDbQuery(noteHistory, ['transactions', 'items']);
  const places = useKnownPlaces();
  const sources = useDbQuery(counterpartyUses, ['transactions', 'items']);
  const [field, setField] = useState<Field>(null);
  const [calendar, setCalendar] = useState(false);
  const [pickingAccount, setPickingAccount] = useState(false);
  // the row is there once there is an account to choose (wave 11): without accounts the entry is as before
  const accounts = useDbQuery(listAccounts, ['accounts']);
  const account = accounts.find((a) => a.id === accountId);
  const withAccounts = accounts.some((a) => !a.archived) || account != null;
  const dayLabel = useDayLabel(occurredAt);
  const typing = field !== null;

  // Back on Android puts the keyboard away but leaves the field focused: end the typing there too
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      if (TextInput.State.currentlyFocusedInput()) Keyboard.dismiss();
      setField(null);
    });
    return () => sub.remove();
  }, []);

  const noteChips = suggestNotes(history, { query: field === 'note' ? note : '', categoryId, limit: 6 })
    .filter((n) => n !== note)
    .map((n) => ({ label: n, apply: () => onNote(n) }));
  const storeChips = suggestStores(places, { query: store, categoryId, limit: SUGGESTIONS_LIMIT }).map((n) => ({ label: n, apply: () => onStore(n) }));
  const fromChips = suggestStores(sources, { query: counterparty, categoryId, limit: SUGGESTIONS_LIMIT }).map((n) => ({ label: n, apply: () => onCounterparty(n) }));

  const pickDay = (d: Date) => {
    onDate(withDay(occurredAt, d));
    setCalendar(false);
  };

  const FIELDS = {
    note: { value: note, onChange: onNote, placeholder: t('add.notePlaceholder') },
    store: { value: store, onChange: onStore, placeholder: t('add.where') },
    from: { value: counterparty, onChange: onCounterparty, placeholder: t('add.from') },
  };
  const input = (which: keyof typeof FIELDS, style: object) => (
    <TextInput
      value={FIELDS[which].value}
      onChangeText={FIELDS[which].onChange}
      placeholder={FIELDS[which].placeholder}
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

  const whereField: Exclude<Field, null> = income ? 'from' : 'store';
  // while typing only the typed field is shown (Артём chose all rows over empty fields as «＋» chips, 2026-12-07)
  const shown = (f: Exclude<Field, null>) => !typing || field === f;
  const noteShown = shown('note');
  const tagsShown = shown('tags');
  const whereShown = shown(whereField);

  return (
    <Animated.View layout={ROW_LAYOUT} style={s.detailCard}>
      {typing && (
        <Tap highlight onPress={() => Keyboard.dismiss()} style={s.summaryRow} accessibilityLabel={t('add.showAll')}>
          <Text style={s.summaryText} numberOfLines={1}>
            {[dayLabel, withAccounts && account ? `${account.icon} ${account.name}` : null].filter(Boolean).join(' · ')}
          </Text>
          <Icon name="expand" size={18} color={c.faint} />
        </Tap>
      )}
      {!typing && (
      <Tap highlight onPress={() => setCalendar(true)} style={s.detailRow} accessibilityLabel={t('add.date')}>
        <Icon name="calendar" size={20} color={c.muted} />
        <Text style={s.detailText} numberOfLines={1}>
          {dayLabel}
        </Text>
        <Icon name="chevronRight" size={20} color={c.faint} />
      </Tap>
      )}
      {!typing && withAccounts && (
        <Tap highlight onPress={() => setPickingAccount(true)} style={[s.detailRow, s.detailDivider]} accessibilityLabel={t('accounts.pick')}>
          <Icon name="wallet" size={20} color={c.muted} />
          <Text style={[s.detailText, !account && { color: c.muted }]} numberOfLines={1}>
            {account ? `${account.icon} ${account.name}` : t('accounts.none')}
          </Text>
          <Icon name="chevronRight" size={20} color={c.faint} />
        </Tap>
      )}
      {noteShown && (
        <View style={[s.detailRow, s.detailDivider]}>
          <Icon name="note" size={20} color={c.muted} />
          {input('note', s.detailInput)}
        </View>
      )}
      {noteShown && (field === 'note' || field === null) && noteChips.length > 0 && <Suggestions chips={noteChips} inset />}
      {tagsShown && (
      <Animated.View layout={ROW_LAYOUT} style={s.detailDivider}>
        <TagField
          tags={tags}
          onChange={onTags}
          draft={tagDraft}
          onDraft={onTagDraft}
          categoryId={categoryId}
          onFocus={() => setField('tags')}
          onBlur={() => setField((f) => (f === 'tags' ? null : f))}
          style={s.tagRow}
          inset
        />
      </Animated.View>
      )}
      {whereShown && (
        <Animated.View layout={ROW_LAYOUT} style={[s.detailRow, s.detailDivider]}>
          <Icon name={income ? 'person' : 'place'} size={20} color={c.muted} />
          {input(whereField as keyof typeof FIELDS, s.detailInput)}
        </Animated.View>
      )}
      {field === 'store' && storeChips.length > 0 && <Suggestions chips={storeChips} inset />}
      {field === 'from' && fromChips.length > 0 && <Suggestions chips={fromChips} inset />}
      {calendarSheet}
      <AccountPicker visible={pickingAccount} kind={kind} value={accountId} onPick={onAccount} onClose={() => setPickingAccount(false)} />
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    detailCard: { backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 48 },
    detailDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    detailText: { ...t.body, color: c.text, flex: 1 },
    detailInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    tagRow: { paddingHorizontal: 14 },
    summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 40 },
    summaryText: { ...t.subhead, color: c.muted, flex: 1 },
  }),
);
