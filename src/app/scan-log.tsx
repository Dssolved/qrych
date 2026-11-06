import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, IconButton } from '@/components/ui';
import { formatDateTime } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { clearScanLog, type ScanLogEntry, useScanLog } from '@/lib/scanLog';
import { makeStyles, usePalette } from '@/lib/theme';
import { useLocale } from '@/i18n';

/** Timings of recent scanner visits: what makes scanning slow, the camera, finding the code or OFD. */
export default function ScanLogScreen() {
  const { t, i18n } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const log = useScanLog();

  const fmt = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const sec = (ms: number | undefined) => (ms == null ? '—' : t('scanLog.sec', { value: fmt.format(ms / 1000) }));
  const part = (label: string, ms: number | undefined) => `${label} ${sec(ms)}`;

  const resultColor = (r: ScanLogEntry['result']) => (r === 'saved' ? c.income : r === 'closed' ? c.muted : c.warning);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            log.length > 0 ? <IconButton icon="trash" color={c.danger} label={t('scanLog.clear')} onPress={clearScanLog} /> : null,
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        {log.length === 0 && <Text style={s.empty}>{t('scanLog.empty')}</Text>}
        {log.length > 1 && (
          <Card style={{ gap: 4 }}>
            <Text style={s.meta}>{t('scanLog.typical')}</Text>
            <Text style={s.body}>
              {[
                part(t('scanLog.camera'), median(log.map((e) => e.cameraMs))),
                part(t('scanLog.find'), median(log.map((e) => e.findMs))),
                part(t('scanLog.ofd'), median(log.map((e) => e.ofdMs))),
              ].join(' · ')}
            </Text>
          </Card>
        )}
        {log.map((e, i) => (
          <Card key={`${e.at}-${i}`} style={{ gap: 4 }}>
            <View style={s.head}>
              <Text style={[s.title, { color: resultColor(e.result) }]}>{t(`scanLog.result.${e.result}`)}</Text>
              <Text style={s.meta}>{formatDateTime(e.at, loc)}</Text>
            </View>
            <Text style={s.body}>
              {(e.result === 'closed'
                ? [part(t('scanLog.camera'), e.cameraMs), part(t('scanLog.total'), e.totalMs)]
                : [part(t('scanLog.camera'), e.cameraMs), part(t('scanLog.find'), e.findMs), part(t('scanLog.ofd'), e.ofdMs)]
              ).join(' · ')}
            </Text>
            {(e.foreign > 0 || e.torch || !!e.error) && (
              <Text style={s.meta}>
                {[
                  e.foreign > 0 && t('scanLog.foreign', { count: e.foreign }),
                  e.torch && t('scanLog.torch'),
                  e.error && errorText(t, e.error),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
          </Card>
        ))}
        <View style={{ height: 24 }} />
      </ScrollView>
    </>
  );
}

function median(values: (number | undefined)[]): number | undefined {
  const xs = values.filter((v): v is number => v != null).sort((a, b) => a - b);
  if (!xs.length) return undefined;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 10 },
    empty: { ...t.body, color: c.muted, textAlign: 'center', marginTop: 32 },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
    title: { ...t.headline, color: c.text },
    meta: { ...t.footnote, color: c.muted },
    body: { ...t.body, color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
