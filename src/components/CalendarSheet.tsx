import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isAfterDay, monthGrid } from '@/lib/calendar';
import { formatDate, isSameDay } from '@/lib/dates';
import { makeStyles, usePalette } from '@/lib/theme';

import { Tap } from './Tap';
import { IconButton } from './ui';
import { useLocale } from '@/i18n';

type Props = {
  visible: boolean;
  value: Date;
  onPick: (day: Date) => void;
  onClose: () => void;
};

// Mounted only while open, so it opens on the picked day's month every time.
export function CalendarSheet(props: Props) {
  return props.visible ? <Sheet {...props} /> : null;
}

/** Monday … Sunday of some week, for the weekday header. */
const WEEK = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i));
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The picker as a bottom sheet of its own. */
function Sheet({ value, onPick, onClose }: Props) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.handle} />
        <CalendarPicker value={value} onPick={onPick} />
      </View>
    </Modal>
  );
}

/**
 * Date picker: "Today" / "Yesterday" on top, then a month grid (weeks from Monday) with ‹ › to
 * page months. Future days are inactive, the picked one is in the accent.
 * Plain JS, so no native module (the system picker is a dialog in the middle of the screen).
 */
export function CalendarPicker({ title, value, onPick }: { title?: string; value: Date; onPick: (day: Date) => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const [today] = useState(() => new Date());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const [shown, setShown] = useState(() => ({ year: value.getFullYear(), month: value.getMonth() }));
  const weeks = monthGrid(shown.year, shown.month);
  const atToday = shown.year === today.getFullYear() && shown.month === today.getMonth();
  const page = (delta: number) => {
    const d = new Date(shown.year, shown.month + delta, 1);
    setShown({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <>
      {title && <Text style={s.title}>{title}</Text>}
      <View style={s.quick}>
        {[
          { label: t('add.today'), day: today },
          { label: t('add.yesterday'), day: yesterday },
        ].map((q) => {
          const active = isSameDay(q.day, value);
          return (
            <Tap key={q.label} onPress={() => onPick(q.day)} style={[s.quickChip, active && s.quickChipActive]}>
              <Text style={[s.quickText, active && s.quickTextActive]}>{q.label}</Text>
            </Tap>
          );
        })}
      </View>
      <View style={s.monthRow}>
        <IconButton icon="chevronLeft" color={c.muted} onPress={() => page(-1)} />
        <Text style={s.monthText}>
          {capitalize(formatDate(new Date(shown.year, shown.month, 1), { month: 'long', year: 'numeric' }, loc))}
        </Text>
        {atToday ? <View style={s.arrowGap} /> : <IconButton icon="chevronRight" color={c.muted} onPress={() => page(1)} />}
      </View>
      <View style={s.week}>
        {WEEK.map((d) => (
          <Text key={d.getDay()} style={s.weekday}>
            {formatDate(d, { weekday: 'short' }, loc)}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={s.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={s.cell} />;
            const future = isAfterDay(day, today);
            const picked = isSameDay(day, value);
            const weekend = i >= 5;
            return (
              <View key={i} style={s.cell}>
                <Tap
                  onPress={() => onPick(day)}
                  disabled={future}
                  scaleTo={0.9}
                  style={[s.day, picked && s.dayPicked, isSameDay(day, today) && !picked && s.dayToday]}>
                  <Text
                    style={[
                      s.dayText,
                      weekend && { color: c.weekend },
                      future && { color: c.faint },
                      picked && { color: c.onAccent },
                    ]}>
                    {day.getDate()}
                  </Text>
                </Tap>
              </View>
            );
          })}
        </View>
      ))}
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 12 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.title, color: c.text, paddingHorizontal: 4, marginBottom: 8 },
    quick: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
    quickChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: c.surface },
    quickChipActive: { backgroundColor: c.accent },
    quickText: { ...t.subhead, fontWeight: '500', color: c.text },
    quickTextActive: { color: c.onAccent },
    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
    monthText: { ...t.headline, color: c.text },
    arrowGap: { width: 40 },
    week: { flexDirection: 'row' },
    weekday: { ...t.caption, color: c.muted, flex: 1, textAlign: 'center', paddingVertical: 6 },
    cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
    day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    dayPicked: { backgroundColor: c.accent },
    dayToday: { borderWidth: 1.5, borderColor: c.border },
    dayText: { ...t.callout, color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
