import Constants from 'expo-constants';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { Tap } from '@/components/Tap';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { useBackupAlert, useBackupAlertText } from '@/components/BackupAlert';
import { Button, Card, Segmented, Toggle } from '@/components/ui';
import { addDemoAdjustedReceipt, addDemoKaspiPushes, addDemoLoadingReceipt, addDemoPendingReceipt, demoArrival, addDemoPriceHistory, seedDemoData, seedThreeYears } from '@/db/demo';
import { writeSnapshot } from '@/db/backupFiles';
import { clearMonthCache } from '@/db/monthCache';
import { checkPending, countRecheckable } from '@/db/receiptChecks';
import { resetApp } from '@/db/resetApp';
import { clearAllData, listBankNotifications } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { collectorAvailable, collectorEnabled, openCollectorSettings } from '@/lib/kaspiNotifications';
import { askUnlock, lockAvailable } from '@/lib/appLock';
import { useScanLog } from '@/lib/scanLog';
import { type LangPref, type ThemePref, updateSettings, useSettings } from '@/lib/settings';
import { useTabBannerFloor, useTabBottomSpace } from '@/lib/bannerSpace';
import { makeStyles, usePalette } from '@/lib/theme';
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
  // the bottom banners stand on this tab's bottom edge, over the tab bar
  const [floorRef, onFloorLayout] = useTabBannerFloor();
  const bottomSpace = useTabBottomSpace();
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const settings = useSettings();
  const scanLog = useScanLog();
  const backupAlert = useBackupAlert();
  // receipts of the last two weeks still waiting for OFD: the button says how many it will ask about
  const recheckable = useDbQuery(countRecheckable, ['transactions']);
  const backupProblem = useBackupAlertText(backupAlert);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // deleting everything asks twice; 0 = not asking
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  // QRych Dev: throws while drawing, to see the error screen
  const [crash, setCrash] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View ref={floorRef} onLayout={onFloorLayout} style={[s.screen, { paddingTop: insets.top }]}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingTop: 16, gap: 12, paddingBottom: 16 + bottomSpace }}>
      <Text style={s.title}>{t('settings.title')}</Text>

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 8 }}>
          <Text style={s.h}>{t('settings.language')}</Text>
          <Segmented<LangPref>
            value={settings.lang}
            onChange={(lang) => updateSettings({ lang })}
            options={[
              { value: 'system', label: t('settings.systemLang') },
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
              { value: 'system', label: t('settings.systemTheme') },
              { value: 'light', label: t('settings.light') },
              { value: 'dark', label: t('settings.dark') },
            ]}
          />
        </View>
        {/* dev-only tools: demo data, pretend scans, alerts and rescue screens; not translated on purpose */}
        {__DEV__ && (
          <View style={{ gap: 8 }}>
            <Button title="Fill with demo data" onPress={() => run(async () => seedDemoData())} disabled={busy} />
            <Button title="Fill with 3 years" onPress={() => run(async () => seedThreeYears())} disabled={busy} />
            <Button title="Add a pending receipt" onPress={() => run(addDemoPendingReceipt)} disabled={busy} />
            {/* wave 15: the newest receipt laid out by hand «comes» from OFD — the banner and the question */}
            <Button title="OFD gives the laid-out receipt" onPress={() => run(demoArrival)} disabled={busy} />
            <Button title="Add a receipt that loads" onPress={() => run(addDemoLoadingReceipt)} disabled={busy} />
            <Button title="Add a receipt · discount" onPress={() => run(async () => addDemoAdjustedReceipt('discount'))} disabled={busy} />
            <Button title="Add a receipt · service markup" onPress={() => run(async () => addDemoAdjustedReceipt('markup'))} disabled={busy} />
            <Button title="Add a product · price in two stores" onPress={() => run(async () => addDemoPriceHistory())} disabled={busy} />
            {/* the Inbox is Android's: on iOS these would be rows nothing shows */}
            {collectorAvailable && <Button title="Add Kaspi pushes (Inbox)" onPress={() => run(async () => addDemoKaspiPushes())} disabled={busy} />}
            {/* the whole scan path without a receipt in hand: the camera «reads» one by itself */}
            <Button title="Scan for pretend · OFD fast" onPress={() => openScreen({ pathname: '/scan', params: { demo: 'fast' } })} />
            <Button title="Scan for pretend · OFD in 4 s" onPress={() => openScreen({ pathname: '/scan', params: { demo: 'slow' } })} />
            <Button title="Scan for pretend · OFD never" onPress={() => openScreen({ pathname: '/scan', params: { demo: 'never' } })} />
            <Button title="Scan for pretend · unknown OFD" onPress={() => openScreen({ pathname: '/scan', params: { demo: 'unknown' } })} />
            {/* a server that leaves out its intermediate, as oofd does, but none the app ships: «HTTP 200» means the
                app fetched the missing link itself (modules/missing-intermediate) */}
            <Button
              title="Missing intermediate · badssl"
              onPress={() =>
                run(async () => {
                  const res = await fetch('https://incomplete-chain.badssl.com/').then(
                    (r) => `HTTP ${r.status}`,
                    (e: unknown) => String(e),
                  );
                  console.log('[tls] incomplete-chain.badssl.com:', res);
                  setError(`incomplete-chain.badssl.com: ${res}`);
                })
              }
              disabled={busy}
            />
            <Text style={s.h}>Backup alert · dev</Text>
            <Segmented
              value={settings.devBackupAlert}
              onChange={(devBackupAlert) => updateSettings({ devBackupAlert })}
              options={[
                { value: 'real', label: 'real' },
                { value: 'folderLost', label: 'folder lost' },
                { value: 'failing', label: '3 days' },
              ]}
            />
            <Text style={s.h}>Rescue screens · dev</Text>
            <Button title="Crash while drawing" variant="danger" onPress={() => setCrash(true)} />
            <Button title="Pretend migration failed" variant="danger" onPress={() => updateSettings({ devFailMigration: true })} />
            {crash && <Crash />}
          </View>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <ListsRow icon="category" title={t('categories.title')} hint={t('categories.hint')} onPress={() => openScreen('/categories')} />
        <ListsRow icon="wallet" title={t('accounts.title')} hint={t('accounts.hint')} onPress={() => openScreen('/accounts')} divider />
        <ListsRow icon="tag" title={t('tags.title')} hint={t('tags.hint')} onPress={() => openScreen('/tags')} divider />
        <ListsRow icon="place" title={t('places.title')} hint={t('places.hint')} onPress={() => openScreen('/places')} divider />
        <ListsRow
          icon="unarchive"
          title={t('settings.backup')}
          hint={backupProblem ? backupProblem.title : t('settings.backupRow')}
          warn={!!backupProblem}
          onPress={() => openScreen('/backup')}
          divider
        />
      </Card>

      <LockCard />

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.receipts')}</Text>
        <Text style={s.muted}>{t('settings.receiptsHint')}</Text>
        <Button
          title={recheckable ? t('settings.recheckCount', { n: recheckable }) : t('settings.recheck')}
          icon="refresh"
          disabled={busy}
          onPress={() => run(() => checkPending({ minIntervalMs: 0, all: true }))}
        />
      </Card>

      {/* the scan log is a tool for tuning the scanner: a card only in QRych Dev; in QRych — a long press on the version */}
      {__DEV__ && (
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
      )}

      {/* access is given once: the card stays out of the way, just above the data (wave 13) */}
      {collectorAvailable && <CollectorCard />}

      <Card style={{ gap: 10 }}>
        <Text style={s.h}>{t('settings.data')}</Text>
        <Text style={s.muted}>{t('settings.dataHint')}</Text>
        <Button title={t('settings.deleteAll')} variant="danger" disabled={busy} onPress={() => setClearStep(1)} />
        <Button title={t('settings.resetApp')} variant="danger" disabled={busy} onPress={() => setResetStep(1)} />
      </Card>

      <Tap onLongPress={() => openScreen('/scan-log')} delayLongPress={600} scaleTo={1} accessibilityHint={t('scanLog.title')}>
        <Text style={[s.muted, { textAlign: 'center' }]}>
          QRych · {t('settings.version', { version: Constants.expoConfig?.version })}
        </Text>
      </Tap>
    </ScrollView>
    <ConfirmSheet
      visible={clearStep > 0}
      title={t(clearStep === 2 ? 'settings.sure' : 'settings.deleteAllConfirm')}
      lines={clearStep === 2 ? [] : [t('settings.deleteAllWarn')]}
      confirm={t(clearStep === 2 ? 'settings.yesDeleteAll' : 'common.delete')}
      cancel={clearStep === 2 ? t('common.no') : undefined}
      danger
      onClose={() => setClearStep(0)}
      onConfirm={() => {
        if (clearStep === 1) return setClearStep(2);
        setClearStep(0);
        // a snapshot first, as before an import: «Бэкап» then offers to bring the data back. If it
        // can't be written, nothing is deleted.
        run(async () => {
          writeSnapshot();
          clearAllData();
          clearMonthCache();
          updateSettings({ savedTags: [], savedPlaces: [] });
        });
      }}
    />
    <ConfirmSheet
      visible={resetStep > 0}
      title={t(resetStep === 2 ? 'settings.sure' : 'settings.resetAppConfirm')}
      lines={resetStep === 2 ? [] : [t('settings.resetAppWarn')]}
      confirm={t(resetStep === 2 ? 'settings.yesResetApp' : 'settings.resetAppButton')}
      cancel={resetStep === 2 ? t('common.no') : undefined}
      danger
      onClose={() => setResetStep(0)}
      onConfirm={() => {
        if (resetStep === 1) return setResetStep(2);
        setResetStep(0);
        resetApp();
      }}
    />
    <ConfirmSheet visible={!!error} title={t('settings.error')} lines={error ? [error] : []} onClose={() => setError(undefined)} />
    </View>
  );
}

/** QRych Dev: an error while drawing, caught by the root ErrorBoundary. */
function Crash(): null {
  throw new Error('pretend (dev): crashed while drawing the settings');
}

function ListsRow({
  icon,
  title,
  hint,
  warn,
  divider,
  onPress,
}: {
  icon: IconName;
  title: string;
  hint: string;
  /** the hint is a problem to look at */
  warn?: boolean;
  divider?: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Tap highlight onPress={onPress} style={[s.navRow, divider && s.navDivider]}>
      <Icon name={icon} size={24} color={c.text} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.h}>{title}</Text>
        <Text style={[s.muted, warn && { color: c.warning }]}>{hint}</Text>
      </View>
      <Icon name="chevronRight" size={22} color={c.faint} />
    </Tap>
  );
}

/**
 * Entry by fingerprint: turning it on or off asks the prompt first — on, to be sure it works on this phone;
 * off, so that whoever holds the unlocked phone can't just switch it off. Without a screen lock there is nothing to ask.
 */
function LockCard() {
  const { t } = useTranslation();
  const s = useStyles();
  const { appLock } = useSettings();
  const [available, setAvailable] = useState<boolean | null>(null);

  // the screen lock is set in system settings: re-check when the user comes back
  useEffect(() => {
    const check = () => void lockAvailable().then(setAvailable);
    check();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => sub.remove();
  }, []);

  const ios = Platform.OS === 'ios';
  const usable = available === true || appLock;
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Tap
        highlight
        disabled={!usable}
        onPress={async () => {
          if ((await askUnlock(t('lock.prompt'), t('common.cancel'))) === 'failed') return;
          updateSettings({ appLock: !appLock });
        }}
        style={s.navRow}
        accessibilityRole="switch"
        accessibilityState={{ checked: appLock, disabled: !usable }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h}>{t(ios ? 'lock.titleIos' : 'lock.title')}</Text>
          <Text style={s.muted}>{available === false && !appLock ? t('lock.unavailable') : t(ios ? 'lock.hintIos' : 'lock.hint')}</Text>
        </View>
        <Toggle value={appLock} />
      </Tap>
    </Card>
  );
}

/**
 * Kaspi notifications: only the access. The pushes as they came are a tool for learning their formats: a row in
 * QRych Dev; in QRych — a long press on the card's title (as the scan log on the version).
 */
function CollectorCard() {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const [enabled, setEnabled] = useState(collectorEnabled);
  const count = useDbQuery(() => (__DEV__ ? listBankNotifications().length : 0), ['bank_notifications']);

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
        {/* connected: a green check by the name says it, not a line of text (Артём, 2026-12-09) */}
        <Tap onLongPress={() => openScreen('/bank-notifications')} delayLongPress={600} scaleTo={1} accessibilityHint={t('bank.collected')} style={s.titleRow}>
          <Text style={s.h}>{t('bank.title')}</Text>
          {enabled && (
            <View style={[s.connected, { backgroundColor: c.income }]} accessible accessibilityLabel={t('bank.enabled')}>
              <Icon name="check" size={14} color={c.bg} />
            </View>
          )}
        </Tap>
        <Text style={s.muted}>{t('bank.hint')}</Text>
        {!enabled && <Button title={t('bank.enable')} onPress={openCollectorSettings} />}
      </View>
      {__DEV__ && (
        <Tap highlight onPress={() => openScreen('/bank-notifications')} style={[s.navRow, s.navDivider]}>
          <Text style={[s.h, { flex: 1 }]}>{t('bank.collected')}</Text>
          <Text style={s.muted}>{count}</Text>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      )}
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    title: { ...t.largeTitle, color: c.text, marginBottom: 4 },
    h: { ...t.headline, color: c.text },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
    connected: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    muted: { ...t.subhead, color: c.muted },
    navRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
    navDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  }),
);
