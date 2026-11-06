import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, IconButton } from '@/components/ui';
import { exportBankNotifications, listBankNotifications } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { formatDateTime } from '@/lib/dates';
import { makeStyles, usePalette } from '@/lib/theme';
import { useLocale } from '@/i18n';

/** The raw Kaspi notifications collected so far: samples for writing the parsers. */
export default function BankNotificationsScreen() {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const rows = useDbQuery(listBankNotifications, ['bank_notifications']);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            rows.length > 0 ? (
              <IconButton icon="share" color={c.muted} label={t('bank.share')} onPress={() => exportBankNotifications()} />
            ) : null,
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        {rows.length === 0 && <Text style={s.empty}>{t('bank.empty')}</Text>}
        {rows.map((n) => {
          const lines: string[] = n.lines ? JSON.parse(n.lines) : [];
          const body = n.bigText ?? (lines.length ? lines.join('\n') : n.text);
          return (
            <Card key={n.id} style={{ gap: 4 }}>
              <Text style={s.meta}>{formatDateTime(n.postedAt, loc)}</Text>
              {!!n.title && <Text style={s.title}>{n.title}</Text>}
              {!!body && <Text style={s.body}>{body}</Text>}
              {!!n.subText && <Text style={s.meta}>{n.subText}</Text>}
            </Card>
          );
        })}
        <View style={{ height: 24 }} />
      </ScrollView>
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 10 },
    empty: { ...t.body, color: c.muted, textAlign: 'center', marginTop: 32 },
    meta: { ...t.footnote, color: c.muted },
    title: { ...t.headline, color: c.text },
    body: { ...t.body, color: c.text },
  }),
);
