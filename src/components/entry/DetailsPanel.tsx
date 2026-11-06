import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { CalendarSheet } from '@/components/CalendarSheet';
import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { noteHistory, storeUses, taggedNotes } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useLocale } from '@/i18n';
import { formatDate, formatDay, fromLocalIso, isSameDay, toLocalIso } from '@/lib/dates';
import { completeTag, suggestNotes, suggestTags, typedTag } from '@/lib/notes';
import { suggestStores } from '@/lib/stores';
import { makeStyles, usePalette } from '@/lib/theme';

/** which detail field is being typed in: suggestions follow it */
type Field = 'note' | 'store' | null;

/** suggestion rows come and go: what is below them slides instead of jumping */
const ROW_LAYOUT = LinearTransition.duration(150);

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
export function DetailsPanel({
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
    detailCard: { backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 48 },
    detailDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    detailText: { ...t.body, color: c.text, flex: 1 },
    detailInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    chips: { gap: 6 },
    chipsInset: { paddingHorizontal: 14, paddingBottom: 10 },
    suggestion: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: c.surfaceAlt, maxWidth: 240 },
    suggestionText: { ...t.subhead, color: c.text },
  }),
);
