import Constants from 'expo-constants';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { Tap } from '@/components/Tap';
import { Button, Card, Segmented } from '@/components/ui';
import { addDemoLoadingReceipt, addDemoPendingReceipt, seedDemoData } from '@/db/demo';
import { checkPending } from '@/db/receiptChecks';
import { clearAllData, exportBackup, listBankNotifications } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { collectorAvailable, collectorEnabled, openCollectorSettings } from '@/lib/kaspiNotifications';
import { useScanLog } from '@/lib/scanLog';
import { type DayGroupVariant, type DayHeaderVariant, type LangPref, type SummaryVariant, type ThemePref, updateSettings, useSettings } from '@/lib/settings';
import { DESIGN_BASES, type DesignBase, makeStyles, usePalette } from '@/lib/theme';
import { FONT_CHOICES, type FontChoice } from '@/lib/typography';
import { DAY_GROUP_VARIANTS, DAY_HEADER_VARIANTS, SUMMARY_VARIANTS } from '@/lib/variants';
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
  const scanLog = useScanLog();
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
            <Text style={s.h}>Day header · dev</Text>
            <Segmented<DayHeaderVariant>
              value={settings.dayHeader}
              onChange={(dayHeader) => updateSettings({ dayHeader })}
              options={DAY_HEADER_VARIANTS.map((v) => ({ value: v, label: v }))}
            />
            <Text style={s.h}>Day group · dev</Text>
            <Segmented<DayGroupVariant>
              value={settings.dayGroup}
              onChange={(dayGroup) => updateSettings({ dayGroup })}
              options={DAY_GROUP_VARIANTS.map((v) => ({ value: v, label: v }))}
            />
            <Text style={s.h}>Summary · dev</Text>
            <Segmented<SummaryVariant>
              value={settings.summary}
              onChange={(summary) => updateSettings({ summary })}
              options={SUMMARY_VARIANTS.map((v) => ({ value: v, label: v }))}
            />
            <Button title="Fill with demo data" onPress={() => run(async () => seedDemoData())} disabled={busy} />
            <Button title="Add a pending receipt" onPress={() => run(addDemoPendingReceipt)} disabled={busy} />
            <Button title="Add a receipt that loads" onPress={() => run(addDemoLoadingReceipt)} disabled={busy} />
          </View>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {/* turning the option off also shows hidden amounts again */}
        <Tap
          highlight
          onPress={() => updateSettings({ hideByTap: !settings.hideByTap, hideAmounts: false })}
          style={s.navRow}>
          <Icon name="hidden" size={24} color={c.text} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h}>{t('settings.hideAmounts')}</Text>
            <Text style={s.muted}>{t('settings.hideAmountsHint')}</Text>
          </View>
          <Switch
            value={settings.hideByTap}
            onValueChange={(hideByTap) => updateSettings({ hideByTap, hideAmounts: false })}
            trackColor={{ false: c.surfaceAlt, true: c.accent }}
            thumbColor={c.surface}
          />
        </Tap>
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

      {collectorAvailable && <CollectorCard />}

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.backup')}</Text>
        <Text style={s.muted}>{t('settings.backupHint')}</Text>
        <Button title={t('settings.export')} icon="share" disabled={busy} onPress={() => run(exportBackup)} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.receipts')}</Text>
        <Text style={s.muted}>{t('settings.receiptsHint')}</Text>
        <Button title={t('settings.recheck')} icon="refresh" disabled={busy} onPress={() => run(() => checkPending({ minIntervalMs: 0, all: true }))} />
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Tap highlight onPress={() => openScreen('/scan-log')} style={s.navRow}>
          <Icon name="qr" size={24} color={c.text} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h}>{t('scanLog.title')}</Text>
            <Text style={s.muted}>{t('scanLog.hint')}</Text>
          </View>
          <Text style={s.muted}>{scanLog.length}</Text>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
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

/** Kaspi notification collector: access status and the samples gathered so far. */
function CollectorCard() {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const [enabled, setEnabled] = useState(collectorEnabled);
  const count = useDbQuery(() => listBankNotifications().length, ['bank_notifications']);

  // access is granted in system settings: re-check when the user comes back
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setEnabled(collectorEnabled());
    });
    return () => sub.remove();
  }, []);

  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ padding: 16, gap: 10 }}>
        <Text style={s.h}>{t('bank.title')}</Text>
        <Text style={s.muted}>{t('bank.hint')}</Text>
        {enabled ? (
          <Text style={[s.muted, { color: c.income }]}>{t('bank.enabled')}</Text>
        ) : (
          <Button title={t('bank.enable')} onPress={openCollectorSettings} />
        )}
      </View>
      <Tap highlight onPress={() => openScreen('/bank-notifications')} style={[s.navRow, s.navDivider]}>
        <Text style={[s.h, { flex: 1 }]}>{t('bank.collected')}</Text>
        <Text style={s.muted}>{count}</Text>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    title: { ...t.largeTitle, color: c.text, marginBottom: 4 },
    h: { ...t.headline, color: c.text },
    muted: { ...t.subhead, color: c.muted },
    navRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
    navDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  }),
);
