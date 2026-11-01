import Constants from 'expo-constants';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { Tap } from '@/components/Tap';
import { Button, Card, Segmented } from '@/components/ui';
import { seedDemoData } from '@/db/demo';
import { clearAllData, exportBackup, retryPendingReceipts } from '@/db/repo';
import { type LangPref, type ThemePref, updateSettings, useSettings } from '@/lib/settings';
import { DESIGN_BASES, type DesignBase, makeStyles, usePalette } from '@/lib/theme';
import { FONT_CHOICES, type FontChoice } from '@/lib/typography';
import { openScreen } from '@/lib/nav';

export default function SettingsTab() {
  return (
    <LazyTab>
      <SettingsScreen />
    </LazyTab>
  );
}

function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert(t('settings.error'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmClear = () =>
    Alert.alert(t('settings.deleteAllConfirm'), t('settings.deleteAllWarn'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('settings.sure'), undefined, [
            { text: t('common.no'), style: 'cancel' },
            { text: t('settings.yesDeleteAll'), style: 'destructive', onPress: clearAllData },
          ]),
      },
    ]);

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 16, gap: 12 }}>
      <Text style={s.title}>{t('settings.title')}</Text>

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 8 }}>
          <Text style={s.h}>{t('settings.language')}</Text>
          <Segmented<LangPref>
            value={settings.lang}
            onChange={(lang) => updateSettings({ lang })}
            options={[
              { value: 'system', label: t('settings.system') },
              { value: 'ru', label: 'Русский' },
              { value: 'en', label: 'English' },
            ]}
          />
        </View>
        <View style={{ gap: 8 }}>
          <Text style={s.h}>{t('settings.theme')}</Text>
          <Segmented<ThemePref>
            value={settings.theme}
            onChange={(theme) => updateSettings({ theme })}
            options={[
              { value: 'system', label: t('settings.system') },
              { value: 'light', label: t('settings.light') },
              { value: 'dark', label: t('settings.dark') },
            ]}
          />
        </View>
        {/* dev-only tool for comparing palettes on the phone; not translated on purpose */}
        {__DEV__ && (
          <View style={{ gap: 8 }}>
            <Text style={s.h}>Palette · dev</Text>
            <Segmented<DesignBase>
              value={settings.design}
              onChange={(design) => updateSettings({ design })}
              options={DESIGN_BASES.map((b) => ({ value: b, label: b }))}
            />
            <Text style={s.h}>Font · dev</Text>
            <Segmented<FontChoice>
              value={settings.font}
              onChange={(font) => updateSettings({ font })}
              options={FONT_CHOICES.map((f) => ({ value: f, label: f }))}
            />
            <Button title="Fill with demo data" onPress={() => run(async () => seedDemoData())} disabled={busy} />
          </View>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Tap highlight onPress={() => openScreen('/categories')} style={s.navRow}>
          <Icon name="category" size={24} color={c.text} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h}>{t('categories.title')}</Text>
            <Text style={s.muted}>{t('categories.hint')}</Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.backup')}</Text>
        <Text style={s.muted}>{t('settings.backupHint')}</Text>
        <Button title={t('settings.export')} icon="share" disabled={busy} onPress={() => run(exportBackup)} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.receipts')}</Text>
        <Text style={s.muted}>{t('settings.receiptsHint')}</Text>
        <Button title={t('settings.recheck')} icon="refresh" disabled={busy} onPress={() => run(() => retryPendingReceipts(0))} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.data')}</Text>
        <Text style={s.muted}>{t('settings.dataHint')}</Text>
        <Button title={t('settings.deleteAll')} variant="danger" disabled={busy} onPress={confirmClear} />
      </Card>

      <Text style={[s.muted, { textAlign: 'center' }]}>
        QRych · {t('settings.version', { version: Constants.expoConfig?.version })}
      </Text>
    </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    title: { ...t.largeTitle, color: c.text, marginBottom: 4 },
    h: { ...t.headline, color: c.text },
    muted: { ...t.subhead, color: c.muted },
    navRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  }),
);
