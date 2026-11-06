import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLocale } from '@/i18n';
import { shortMonthYear } from '@/lib/dates';

import {
  allTimePeriod,
  customPeriod,
  dayKey,
  isAllTime,
  monthOf,
  monthsBetween,
  parseDay,
  type Period,
  periodAt,
  type PeriodKind,
  periodKey,
  fromPeriodKey,
  periodLabel,
  shiftPeriod,
} from '@/lib/period';
import { makeStyles, usePalette } from '@/lib/theme';

import { CalendarPicker } from './CalendarSheet';
import { PeriodSwap } from './PeriodSwap';
import { Tap } from './Tap';
import { IconButton, Segmented } from './ui';

const DOUBLE_TAP_MS = 350;

/**
 * Android: asks for a date with the system (Material 3) picker; resolves null when dismissed.
 * The Material picker works in UTC: local midnight in UTC+5 is the previous day there,
 * so dates go in and come out at local noon, far from any day boundary.
 */
function pickDateAndroid(value: Date): Promise<Date | null> {
  const noon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: noon(value),
      mode: 'date',
      design: 'material',
      onChange: (event, date) => resolve(event.type === 'set' && date ? noon(date) : null),
    });
  });
}

/** Period kind tabs + ‹ label ›; "custom" offers all time or two picked days, and has no arrows. */
export function PeriodBar({
  period,
  onChange,
  dir = 0,
  firstDay,
  today,
}: {
  period: Period;
  onChange: (p: Period) => void;
  /** the label swaps with the same slide + fade as the period's content (see PeriodSwap) */
  dir?: -1 | 0 | 1;
  /** day of the first operation, for "all time" */
  firstDay: string | null;
  today: Date;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const c = usePalette();
  const [choosing, setChoosing] = useState(false);
  // iOS: the two days are picked right in the open sheet; `from` is null until the first is picked
  const [picking, setPicking] = useState<{ from: Date | null } | null>(null);

  const lastDay = parseDay(period.end);
  lastDay.setDate(lastDay.getDate() - 1);

  const closeSheet = () => {
    setChoosing(false);
    setPicking(null);
  };

  const pickDates = async () => {
    if (Platform.OS !== 'android') return setPicking({ from: null });
    setChoosing(false);
    const from = await pickDateAndroid(parseDay(period.start));
    if (!from) return;
    const to = await pickDateAndroid(lastDay < from ? from : lastDay);
    if (to) onChange(customPeriod(from, to));
  };

  const pickDay = (day: Date) => {
    if (!picking?.from) return setPicking({ from: day });
    closeSheet();
    onChange(customPeriod(picking.from, day));
  };

  const setKind = (kind: PeriodKind) => {
    if (kind === 'custom') return setChoosing(true);
    // keep looking at the same moment: today if it's inside the current period, else its start
    const inside = dayKey(today) >= period.start && dayKey(today) < period.end;
    onChange(periodAt(kind, inside ? today : parseDay(period.start)));
  };

  // a custom range opens its choices; the others go back to the period with today in it on a double tap
  const lastLabelTap = useRef(0);
  const onLabelTap = () => {
    if (period.kind === 'custom') return setChoosing(true);
    const now = Date.now();
    if (now - lastLabelTap.current > DOUBLE_TAP_MS) {
      lastLabelTap.current = now;
      return;
    }
    lastLabelTap.current = 0;
    Haptics.selectionAsync();
    onChange(periodAt(period.kind, new Date()));
  };

  const custom = period.kind === 'custom';
  const rangeOf = (p: Period) => {
    const months = monthsBetween(p.start, p.end);
    return `${shortMonthYear(monthOf(p.start), loc)} – ${shortMonthYear(months.at(-1)!, loc)} · ${t('stats.months', { count: months.length })}`;
  };

  return (
    <View style={{ gap: 6 }}>
      <Segmented<PeriodKind>
        value={period.kind}
        onChange={setKind}
        options={[
          { value: 'week', label: t('stats.week') },
          { value: 'month', label: t('stats.month') },
          { value: 'year', label: t('stats.year') },
          { value: 'custom', label: t('stats.custom') },
        ]}
      />
      <View style={s.row}>
        {/* a custom range does not step: it is picked again */}
        {custom ? <View style={s.arrowGap} /> : <IconButton icon="chevronLeft" color={c.muted} onPress={() => onChange(shiftPeriod(period, -1))} />}
        <Tap onPress={onLabelTap} scaleTo={0.97} style={s.labelWrap}>
          <PeriodSwap
            periodKey={periodKey(period)}
            dir={dir}
            render={(key) => {
              const p = fromPeriodKey(key);
              const all = isAllTime(p, firstDay, today);
              return (
                <View style={{ alignItems: 'center' }}>
                  <Text style={s.label} numberOfLines={1}>
                    {all ? t('stats.allTime') : periodLabel(p, loc, today)}
                  </Text>
                  {all && <Text style={s.sub}>{rangeOf(p)}</Text>}
                </View>
              );
            }}
          />
        </Tap>
        {custom ? <View style={s.arrowGap} /> : <IconButton icon="chevronRight" color={c.muted} onPress={() => onChange(shiftPeriod(period, 1))} />}
      </View>
      <CustomSheet
        visible={choosing}
        allTime={firstDay ? rangeOf(allTimePeriod(firstDay, today)) : null}
        onAllTime={() => {
          closeSheet();
          if (firstDay) onChange(allTimePeriod(firstDay, today));
        }}
        onDates={pickDates}
        onClose={closeSheet}
        calendar={
          picking && (
            <CalendarPicker
              // remounted for the second day, so it opens on that day's month
              key={picking.from ? 'to' : 'from'}
              title={t(picking.from ? 'stats.pickTo' : 'stats.pickFrom')}
              value={picking.from ? (lastDay < picking.from ? picking.from : lastDay) : parseDay(period.start)}
              onPick={pickDay}
            />
          )
        }
      />
    </View>
  );
}

/** "Custom": all time (from the first operation) or two picked days. */
function CustomSheet({
  visible,
  allTime,
  onAllTime,
  onDates,
  onClose,
  calendar,
}: {
  visible: boolean;
  /** range of all time, null when there is nothing yet */
  allTime: string | null;
  onAllTime: () => void;
  onDates: () => void;
  onClose: () => void;
  /** replaces the options while the days are picked in this sheet */
  calendar: ReactNode;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.handle} />
        {calendar || (
          <>
            <Text style={s.sheetTitle}>{t('stats.customTitle')}</Text>
            {allTime && (
              <Tap highlight onPress={onAllTime} style={s.option}>
                <Text style={s.optionText}>{t('stats.allTime')}</Text>
                <Text style={s.optionSub}>{allTime}</Text>
              </Tap>
            )}
            <Tap highlight onPress={onDates} style={s.option}>
              <Text style={s.optionText}>{t('stats.pickDates')}</Text>
            </Tap>
          </>
        )}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    arrowGap: { width: 40 },
    labelWrap: { minWidth: 170, alignItems: 'center', paddingVertical: 4 },
    label: { ...t.headline, color: c.text },
    sub: { ...t.caption, color: c.muted, fontVariant: ['tabular-nums'] },
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, gap: 8 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    sheetTitle: { ...t.title, color: c.text, marginBottom: 4 },
    option: { backgroundColor: c.surface, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, gap: 2, overflow: 'hidden' },
    optionText: { ...t.body, fontWeight: '600', color: c.text },
    optionSub: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
