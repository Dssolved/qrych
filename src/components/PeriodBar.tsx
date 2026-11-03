import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import {
  customPeriod,
  dayKey,
  parseDay,
  type Period,
  periodAt,
  type PeriodKind,
  periodKey,
  fromPeriodKey,
  periodLabel,
  shiftPeriod,
} from '@/lib/period';
import { useMonthAnim } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { PeriodSwap } from './PeriodSwap';
import { Tap } from './Tap';
import { IconButton, Segmented } from './ui';

/**
 * Asks for a date with the system (Material 3) picker; resolves null when dismissed.
 * The Material picker works in UTC: local midnight in UTC+5 is the previous day there,
 * so dates go in and come out at local noon, far from any day boundary.
 */
function pickDate(value: Date): Promise<Date | null> {
  const noon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  return new Promise((resolve) => {
    if (Platform.OS !== 'android') return resolve(null);
    DateTimePickerAndroid.open({
      value: noon(value),
      mode: 'date',
      design: 'material',
      onChange: (event, date) => resolve(event.type === 'set' && date ? noon(date) : null),
    });
  });
}

/** Period kind tabs + ‹ label › navigation; "custom" asks for a start and an end day. */
export function PeriodBar({
  period,
  onChange,
  dir = 0,
}: {
  period: Period;
  onChange: (p: Period) => void;
  /** the label swaps with the same slide + fade as the period's content (see PeriodSwap) */
  dir?: -1 | 0 | 1;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const mode = useMonthAnim();
  const c = usePalette();

  const pickCustom = async () => {
    const from = await pickDate(parseDay(period.start));
    if (!from) return;
    const lastDay = parseDay(period.end);
    lastDay.setDate(lastDay.getDate() - 1);
    const to = await pickDate(lastDay < from ? from : lastDay);
    if (to) onChange(customPeriod(from, to));
  };

  const setKind = (kind: PeriodKind) => {
    if (kind === 'custom') return pickCustom();
    // keep looking at the same moment: today if it's inside the current period, else its start
    const today = new Date();
    const inside = dayKey(today) >= period.start && dayKey(today) < period.end;
    onChange(periodAt(kind, inside ? today : parseDay(period.start)));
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
        <IconButton icon="chevronLeft" color={c.muted} onPress={() => onChange(shiftPeriod(period, -1))} />
        <Tap disabled={period.kind !== 'custom'} onPress={pickCustom} scaleTo={0.97} style={s.labelWrap}>
          <PeriodSwap
            periodKey={periodKey(period)}
            dir={dir}
            mode={mode}
            render={(key) => (
              <Text style={s.label} numberOfLines={1}>
                {periodLabel(fromPeriodKey(key))}
              </Text>
            )}
          />
        </Tap>
        <IconButton icon="chevronRight" color={c.muted} onPress={() => onChange(shiftPeriod(period, 1))} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    labelWrap: { minWidth: 170, alignItems: 'center', paddingVertical: 4 },
    label: { ...t.headline, color: c.text },
  }),
);
