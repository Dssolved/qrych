import Constants from 'expo-constants';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { Tap } from '@/components/Tap';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { Button, Card, Segmented, Toggle } from '@/components/ui';
import { addDemoLoadingReceipt, addDemoPendingReceipt, seedDemoData, seedThreeYears } from '@/db/demo';
import { checkPending } from '@/db/receiptChecks';
import { backupToFolder, exportBackup, pickBackup, pickBackupFolder, type Picked, restore, restoreSnapshot, snapshotSummary } from '@/db/backupFiles';
import type { BackupSummary } from '@/db/backup';
import { applyMm, countImportedMm, type MmPicked, pickMm, removeImportedMm } from '@/db/mmFiles';
import { clearAllData, countTransactions, listBankNotifications } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { collectorAvailable, collectorEnabled, openCollectorSettings } from '@/lib/kaspiNotifications';
import { useScanLog } from '@/lib/scanLog';
import { folderLabel } from '@/lib/backupSchedule';
import { formatMoney } from '@/lib/money';
import { formatDate, formatDateTime, fromLocalIso, isSameDay } from '@/lib/dates';
import { type LangPref, type ThemePref, updateSettings, useSettings } from '@/lib/settings';
import { DESIGN_BASES, type DesignBase, makeStyles, usePalette } from '@/lib/theme';
import { FONT_CHOICES, type FontChoice } from '@/lib/typography';
import { openScreen } from '@/lib/nav';
import { useLocale } from '@/i18n';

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
  const [error, setError] = useState<string>();
  // deleting everything asks twice; 0 = not asking
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);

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
    <View style={[s.screen, { paddingTop: insets.top }]}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingTop: 16, gap: 12 }}>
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
            <Button title="Fill with 3 years" onPress={() => run(async () => seedThreeYears())} disabled={busy} />
            <Button title="Add a pending receipt" onPress={() => run(addDemoPendingReceipt)} disabled={busy} />
            <Button title="Add a receipt that loads" onPress={() => run(addDemoLoadingReceipt)} disabled={busy} />
          </View>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <ListsRow icon="category" title={t('categories.title')} hint={t('categories.hint')} onPress={() => openScreen('/categories')} />
        <ListsRow icon="tag" title={t('tags.title')} hint={t('tags.hint')} onPress={() => openScreen('/tags')} divider />
        <ListsRow icon="place" title={t('places.title')} hint={t('places.hint')} onPress={() => openScreen('/places')} divider />
      </Card>

      {collectorAvailable && <CollectorCard />}

      <BackupCard busy={busy} run={run} />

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
        <Button title={t('settings.deleteAll')} variant="danger" disabled={busy} onPress={() => setClearStep(1)} />
      </Card>

      <Text style={[s.muted, { textAlign: 'center' }]}>
        QRych · {t('settings.version', { version: Constants.expoConfig?.version })}
      </Text>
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
        clearAllData();
        updateSettings({ savedTags: [], savedPlaces: [] });
      }}
    />
    <ConfirmSheet visible={!!error} title={t('settings.error')} lines={error ? [error] : []} onClose={() => setError(undefined)} />
    </View>
  );
}

function ListsRow({ icon, title, hint, divider, onPress }: { icon: IconName; title: string; hint: string; divider?: boolean; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Tap highlight onPress={onPress} style={[s.navRow, divider && s.navDivider]}>
      <Icon name={icon} size={24} color={c.text} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.h}>{title}</Text>
        <Text style={s.muted}>{hint}</Text>
      </View>
      <Icon name="chevronRight" size={22} color={c.faint} />
    </Tap>
  );
}

/** "30 октября 2026" from a backup's local "YYYY-MM-DDTHH:mm:ss" */
const backupDate = (iso: string, loc: string) =>
  iso ? formatDate(fromLocalIso(iso), { day: 'numeric', month: 'long', year: 'numeric' }, loc) : '—';

/**
 * Backup: share one, restore one from a file (full replacement, after a summary; the data before it
 * can be brought back), and the daily auto backup into a folder on the phone.
 */
function BackupCard({ busy, run }: { busy: boolean; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const c = usePalette();
  const settings = useSettings();
  const [picked, setPicked] = useState<Exclude<Picked, null | { error: unknown }>>();
  const [undoAsk, setUndoAsk] = useState(false);
  const [mm, setMm] = useState<Exclude<MmPicked, null | { error: unknown }>>();
  const [mmDeleteAsk, setMmDeleteAsk] = useState(false);
  const cats = useCategories();
  const imported = useDbQuery(countImportedMm, ['transactions']);
  const [problem, setProblem] = useState<string>();
  // the snapshot appears after a restore and goes after bringing it back: re-read then
  const [snapshot, setSnapshot] = useState<BackupSummary | null>(() => snapshotSummary());
  const current = useDbQuery(countTransactions, ['transactions']);

  const errorText = (e: 'notBackup' | 'broken' | 'newer') =>
    e === 'newer' ? t('settings.errNewer') : e === 'broken' ? t('settings.errBroken') : t('settings.errNotBackup');

  const choose = () =>
    run(async () => {
      setProblem(undefined);
      const res = await pickBackup();
      if (!res) return;
      if ('error' in res) setProblem(errorText(res.error));
      else setPicked(res);
    });

  const apply = (fn: () => void) => {
    try {
      fn();
      setProblem(undefined);
    } catch {
      setProblem(t('settings.errRestore'));
    }
    setSnapshot(snapshotSummary());
  };

  const chooseMm = () =>
    run(async () => {
      setProblem(undefined);
      const res = await pickMm();
      if (!res) return;
      if ('error' in res) setProblem(t('settings.mmNotMm'));
      else if (res.transactions.length === 0) setProblem(t('settings.mmNothing'));
      else setMm(res);
    });

  const sectionName = (key: string) => {
    const cat = [...cats.byId.values()].find((x) => x.key === key);
    return cat ? `${cat.icon} ${cats.name(cat.id)}` : key;
  };
  const mmLines = (picked: NonNullable<typeof mm>) => {
    const { summary: m } = picked;
    const skipped = [
      m.skipped.adjustments && t('settings.mmSkipAdjust', { n: m.skipped.adjustments }),
      m.skipped.afterCutoff && t('settings.mmSkipLater', { n: m.skipped.afterCutoff }),
      m.skipped.deleted && t('settings.mmSkipDeleted', { n: m.skipped.deleted }),
      m.skipped.service && t('settings.mmSkipService', { n: m.skipped.service }),
      m.skipped.otherCurrency && t('settings.mmSkipCurrency', { n: m.skipped.otherCurrency, list: m.otherCurrencies.join(', ') }),
    ].filter(Boolean);
    return [
      t('settings.mmPeriod', { from: backupDate(m.from ?? '', loc), to: backupDate(m.to ?? '', loc) }),
      t('settings.mmTotals', {
        ex: m.expense.count,
        exSum: formatMoney(m.expense.sum),
        in: m.income.count,
        inSum: formatMoney(m.income.sum),
      }),
      ...(skipped.length ? [t('settings.mmSkipped', { list: skipped.join(', ') })] : []),
      ...(m.already ? [t('settings.mmAlready', { n: m.already })] : []),
      t('settings.mmBySection'),
      ...m.bySection.map((x) => `${sectionName(x.key)} — ${x.count} · ${formatMoney(x.sum)}`),
      ...(m.unmapped.length
        ? [
            t('settings.mmUnmapped', { to: sectionName('other') }),
            ...m.unmapped.map((u) => `${u.name} — ${u.count} → ${sectionName(u.key)}`),
          ]
        : []),
      t('settings.mmSnapshot', { n: current }),
    ];
  };

  const toggleAuto = () =>
    run(async () => {
      if (settings.autoBackup) return updateSettings({ autoBackup: false });
      // turning it on needs a folder: ask for one when there is none (or it was lost)
      if (!settings.backupDir || settings.backupDirLost) {
        if (!(await pickBackupFolder())) return;
      }
      updateSettings({ autoBackup: true, backupDirLost: false });
      backupToFolder();
    });

  const last = settings.lastBackupAt;
  const lastText = !last
    ? t('settings.lastNever')
    : t('settings.lastBackup', {
        when: isSameDay(fromLocalIso(last), new Date())
          ? t('settings.todayAt', { time: last.slice(11, 16) })
          : formatDateTime(last, loc),
      });

  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={s.cardBody}>
        <Text style={s.h}>{t('settings.backup')}</Text>
        <Text style={s.muted}>{t('settings.backupHint')}</Text>
        <Button title={t('settings.export')} icon="share" disabled={busy} onPress={() => run(exportBackup)} />
        <Button title={t('settings.restore')} icon="unarchive" disabled={busy} onPress={choose} />
        <Button title={t('settings.mmImport')} disabled={busy} onPress={chooseMm} />
        {problem && <Text style={[s.muted, { color: c.danger }]}>{problem}</Text>}
      </View>
      {snapshot && (
        <Tap highlight onPress={() => setUndoAsk(true)} style={[s.navRow, s.navDivider]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h}>{t('settings.undoRestore')}</Text>
            <Text style={s.muted}>{t('settings.undoRestoreHint', { date: backupDate(snapshot.exportedAt, loc), tx: snapshot.transactions })}</Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      )}
      {imported > 0 && (
        <Tap highlight onPress={() => setMmDeleteAsk(true)} style={[s.navRow, s.navDivider]}>
          <Text style={[s.h, { flex: 1 }]}>{t('settings.mmDelete', { n: imported })}</Text>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      )}
      <Tap
        highlight
        onPress={toggleAuto}
        accessibilityRole="switch"
        accessibilityState={{ checked: settings.autoBackup }}
        style={[s.navRow, s.navDivider]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h}>{t('settings.autoBackup')}</Text>
          <Text style={s.muted}>{t('settings.autoBackupHint')}</Text>
        </View>
        <Toggle value={settings.autoBackup} />
      </Tap>
      <Tap highlight onPress={() => run(pickBackupFolder)} style={[s.navRow, s.navDivider]}>
        <View style={{ flex: 1, gap: 2 }}>
          {settings.backupDirLost ? (
            <Text style={[s.h, { color: c.warning }]}>{t('settings.folderLost')}</Text>
          ) : (
            <Text style={s.h} numberOfLines={1}>
              {settings.backupDir ? t('settings.folder', { name: folderLabel(settings.backupDir) }) : t('settings.folderPick')}
            </Text>
          )}
          {settings.backupDir && <Text style={s.muted}>{lastText}</Text>}
        </View>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
      {settings.backupDir && !settings.backupDirLost && (
        <View style={[s.cardBody, s.navDivider]}>
          <Button title={t('settings.saveNow')} disabled={busy} onPress={() => run(async () => backupToFolder())} />
        </View>
      )}

      <ConfirmSheet
        visible={!!picked}
        title={t('settings.restoreTitle')}
        lines={
          picked
            ? [
                t('settings.restoreSummary', {
                  date: backupDate(picked.summary.exportedAt, loc),
                  tx: picked.summary.transactions,
                  items: picked.summary.items,
                  cats: picked.summary.categories,
                }),
                t('settings.restoreReplace', { current }),
              ]
            : []
        }
        confirm={t('settings.restoreConfirm')}
        onClose={() => setPicked(undefined)}
        onConfirm={() => {
          const backup = picked?.backup;
          setPicked(undefined);
          if (backup) apply(() => restore(backup));
        }}
      />
      <ConfirmSheet
        visible={!!mm}
        title={t('settings.mmTitle')}
        lines={mm ? mmLines(mm) : []}
        confirm={t('settings.mmConfirm')}
        onClose={() => setMm(undefined)}
        onConfirm={() => {
          const txs = mm?.transactions;
          setMm(undefined);
          if (txs) apply(() => applyMm(txs));
        }}
      />
      <ConfirmSheet
        visible={mmDeleteAsk}
        title={t('settings.mmDeleteTitle')}
        lines={[t('settings.mmDeleteText', { n: imported })]}
        confirm={t('settings.mmDeleteConfirm')}
        onClose={() => setMmDeleteAsk(false)}
        onConfirm={() => {
          setMmDeleteAsk(false);
          removeImportedMm();
        }}
      />
      <ConfirmSheet
        visible={undoAsk}
        title={t('settings.undoTitle')}
        lines={[t('settings.undoText')]}
        confirm={t('settings.undoConfirm')}
        onClose={() => setUndoAsk(false)}
        onConfirm={() => {
          setUndoAsk(false);
          apply(restoreSnapshot);
        }}
      />
    </Card>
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
    cardBody: { padding: 16, gap: 10 },
    navRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
    navDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  }),
);
