import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ConfirmSheet } from '@/components/ConfirmSheet';
import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { Button, Card, Toggle } from '@/components/ui';
import type { BackupSummary } from '@/db/backup';
import { backupToFolder, exportBackup, pickBackup, pickBackupFolder, type Picked, restore, restoreSnapshot, setUpBackupFolder, snapshotSummary } from '@/db/backupFiles';
import { applyCsv, countImportedCsv, type CsvPicked, exportCsv, pickCsv, removeImportedCsv } from '@/db/csvFiles';
import { applyMm, countImportedMm, type MmPicked, pickMm, removeImportedMm } from '@/db/mmFiles';
import { countTransactions } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { folderLabel } from '@/lib/backupSchedule';
import { formatDate, formatDateTime, fromLocalIso, isSameDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { updateSettings, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

/** "30 октября 2026" from a backup's local "YYYY-MM-DDTHH:mm:ss" */
const backupDate = (iso: string, loc: string) =>
  iso ? formatDate(fromLocalIso(iso), { day: 'numeric', month: 'long', year: 'numeric' }, loc) : '—';

/**
 * Backup: share one, restore one from a file (full replacement, after a summary; the data before it
 * can be brought back), and the daily auto backup into a folder on the phone.
 */
export default function BackupScreen() {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const c = usePalette();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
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
  const [picked, setPicked] = useState<Exclude<Picked, null | { error: unknown }>>();
  const [undoAsk, setUndoAsk] = useState(false);
  const [mm, setMm] = useState<Exclude<MmPicked, null | { error: unknown }>>();
  const [mmDeleteAsk, setMmDeleteAsk] = useState(false);
  const [csv, setCsv] = useState<Exclude<CsvPicked, null | { error: unknown }>>();
  const [csvDeleteAsk, setCsvDeleteAsk] = useState(false);
  const importedCsv = useDbQuery(countImportedCsv, ['transactions']);
  const cats = useCategories();
  const imported = useDbQuery(countImportedMm, ['transactions']);
  const [problem, setProblem] = useState<string>();
  // the block whose action the problem came from: shown right under its buttons
  const [problemArea, setProblemArea] = useState<'file' | 'other'>('file');
  // the snapshot appears after a restore and goes after bringing it back: re-read then
  const [snapshot, setSnapshot] = useState<BackupSummary | null>(() => snapshotSummary());
  const current = useDbQuery(countTransactions, ['transactions']);

  const errorText = (e: 'notBackup' | 'broken' | 'newer') =>
    e === 'newer' ? t('settings.errNewer') : e === 'broken' ? t('settings.errBroken') : t('settings.errNotBackup');

  const choose = () =>
    run(async () => {
      setProblem(undefined);
      setProblemArea('file');
      const res = await pickBackup();
      if (!res) return;
      if ('error' in res) setProblem(errorText(res.error));
      else setPicked(res);
    });

  const apply = (fn: () => void, failed = t('settings.errRestore')) => {
    try {
      fn();
      setProblem(undefined);
    } catch {
      setProblem(failed);
    }
    setSnapshot(snapshotSummary());
  };

  const chooseMm = () =>
    run(async () => {
      setProblem(undefined);
      setProblemArea('other');
      const res = await pickMm();
      if (!res) return;
      if ('error' in res) setProblem(t('settings.mmNotMm'));
      else if (res.transactions.length === 0) setProblem(t('settings.mmNothing'));
      else setMm(res);
    });

  const chooseCsv = () =>
    run(async () => {
      setProblem(undefined);
      setProblemArea('other');
      const res = await pickCsv();
      if (!res) return;
      if ('error' in res) setProblem(t('settings.csvNotCsv'));
      else if (res.operations.length === 0) setProblem(t('settings.csvNothing'));
      else setCsv(res);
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

  const csvLines = ({ summary: m }: NonNullable<typeof csv>) => {
    const skipped = [
      m.bad && t('settings.csvSkipBad', { n: m.bad }),
      m.otherCurrency && t('settings.csvSkipCurrency', { n: m.otherCurrency }),
    ].filter(Boolean);
    return [
      t('settings.mmPeriod', { from: backupDate(m.from ?? '', loc), to: backupDate(m.to ?? '', loc) }),
      t('settings.mmTotals', { ex: m.expense.count, exSum: formatMoney(m.expense.sum), in: m.income.count, inSum: formatMoney(m.income.sum) }),
      ...(skipped.length ? [t('settings.mmSkipped', { list: skipped.join(', ') })] : []),
      ...(m.already ? [t('settings.csvAlready', { n: m.already })] : []),
      ...(m.created.length ? [t('settings.csvCreated'), ...m.created.map((x) => `${x.name} — ${x.count}`)] : []),
      ...m.unmapped.map((x) => t('settings.csvNoCategory', { n: x.count, to: x.key ? sectionName(x.key) : t('category.none') })),
      t('settings.mmSnapshot', { n: current }),
    ];
  };

  const toggleAuto = () =>
    run(async () => {
      // turned off on purpose: nothing left to warn about
      if (settings.autoBackup) return updateSettings({ autoBackup: false, backupDirLost: false, backupFailedAt: null });
      // turning it on needs a folder: ask for one when there is none (or it was lost)
      if (!settings.backupDir || settings.backupDirLost) return void (await setUpBackupFolder());
      updateSettings({ autoBackup: true });
      backupToFolder();
    });

  const whenText = (iso: string) =>
    isSameDay(fromLocalIso(iso), new Date()) ? t('settings.todayAt', { time: iso.slice(11, 16) }) : formatDateTime(iso, loc);
  const last = settings.lastBackupAt;
  const lastText = !last ? t('settings.lastNever') : t('settings.lastBackup', { when: whenText(last) });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
    {/* three blocks by what they are for (wave 13): the daily copy on the phone, the backup file, other apps */}
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Tap
        highlight
        onPress={toggleAuto}
        accessibilityRole="switch"
        accessibilityState={{ checked: settings.autoBackup }}
        style={s.navRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.h}>{t('settings.autoBackup')}</Text>
          <Text style={s.muted}>{t('settings.autoBackupHint')}</Text>
        </View>
        <Toggle value={settings.autoBackup} />
      </Tap>
      {/* a lost folder picked again also turns auto backup back on (the old code turned it off) */}
      <Tap highlight onPress={() => run(settings.backupDirLost ? setUpBackupFolder : pickBackupFolder)} style={[s.navRow, s.navDivider]}>
        <View style={{ flex: 1, gap: 2 }}>
          {settings.backupDirLost ? (
            <Text style={[s.h, { color: c.warning }]}>{t('settings.folderLost')}</Text>
          ) : (
            <Text style={s.h} numberOfLines={1}>
              {settings.backupDir ? t('settings.folder', { name: folderLabel(settings.backupDir) }) : t('settings.folderPick')}
            </Text>
          )}
          {settings.backupDir && <Text style={s.muted}>{lastText}</Text>}
          {settings.backupDir && !settings.backupDirLost && settings.backupFailedAt && (
            <Text style={[s.muted, { color: c.warning }]}>{t('settings.lastFailed', { when: whenText(settings.backupFailedAt) })}</Text>
          )}
        </View>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
      {settings.backupDir && !settings.backupDirLost && (
        <View style={[s.cardBody, s.navDivider]}>
          <Button title={t('settings.saveNow')} disabled={busy} onPress={() => run(async () => backupToFolder())} />
        </View>
      )}
    </Card>

    <Card style={s.cardBody}>
      <Text style={s.h}>{t('settings.backupFile')}</Text>
      <Text style={s.muted}>{t('settings.backupHint')}</Text>
      <Button title={t('settings.export')} icon="share" disabled={busy} onPress={() => run(exportBackup)} />
      <Button title={t('settings.restore')} icon="unarchive" disabled={busy} onPress={choose} />
      {problem && problemArea === 'file' && <Text style={[s.muted, { color: c.danger }]}>{problem}</Text>}
    </Card>

    <Card style={s.cardBody}>
      <Text style={s.h}>{t('settings.otherApps')}</Text>
      <Text style={s.muted}>{t('settings.otherAppsHint')}</Text>
      <Button title={t('settings.csvExport')} icon="share" disabled={busy} onPress={() => run(() => exportCsv(cats))} />
      <Button title={t('settings.csvImport')} icon="unarchive" disabled={busy} onPress={chooseCsv} />
      <Button
        title={t('settings.mmImport')}
        leading={<Image source={require('../../assets/brand/money-manager.png')} style={s.mmIcon} accessibilityIgnoresInvertColors />}
        disabled={busy}
        onPress={chooseMm}
      />
      {problem && problemArea === 'other' && <Text style={[s.muted, { color: c.danger }]}>{problem}</Text>}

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
        lines={[t('settings.mmDeleteText', { n: imported }), t('settings.deleteSnapshot')]}
        confirm={t('settings.mmDeleteConfirm')}
        onClose={() => setMmDeleteAsk(false)}
        onConfirm={() => {
          setMmDeleteAsk(false);
          apply(removeImportedMm, t('settings.errDelete'));
        }}
      />
      <ConfirmSheet
        visible={!!csv}
        title={t('settings.csvTitle')}
        lines={csv ? csvLines(csv) : []}
        confirm={t('settings.mmConfirm')}
        onClose={() => setCsv(undefined)}
        onConfirm={() => {
          const operations = csv?.operations;
          setCsv(undefined);
          if (operations) apply(() => applyCsv(operations));
        }}
      />
      <ConfirmSheet
        visible={csvDeleteAsk}
        title={t('settings.csvDeleteTitle')}
        lines={[t('settings.csvDeleteText', { n: importedCsv }), t('settings.deleteSnapshot')]}
        confirm={t('settings.mmDeleteConfirm')}
        onClose={() => setCsvDeleteAsk(false)}
        onConfirm={() => {
          setCsvDeleteAsk(false);
          apply(removeImportedCsv, t('settings.errDelete'));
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
    {/* what replaces or deletes data stands apart at the bottom, in red, so it is not hit on the way to the buttons above */}
    {(snapshot || imported > 0 || importedCsv > 0) && (
      <Card style={s.dangerCard}>
        {snapshot && (
          <Tap highlight onPress={() => setUndoAsk(true)} style={s.navRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.danger}>{t('settings.undoRestore')}</Text>
              <Text style={s.muted}>{t('settings.undoRestoreHint', { date: backupDate(snapshot.exportedAt, loc), tx: snapshot.transactions })}</Text>
            </View>
          </Tap>
        )}
        {imported > 0 && (
          <Tap highlight onPress={() => setMmDeleteAsk(true)} style={[s.navRow, snapshot && s.navDivider]}>
            <Text style={[s.danger, { flex: 1 }]}>{t('settings.mmDelete', { n: imported })}</Text>
          </Tap>
        )}
        {importedCsv > 0 && (
          <Tap highlight onPress={() => setCsvDeleteAsk(true)} style={[s.navRow, (snapshot || imported > 0) && s.navDivider]}>
            <Text style={[s.danger, { flex: 1 }]}>{t('settings.csvDelete', { n: importedCsv })}</Text>
          </Tap>
        )}
      </Card>
    )}
    <ConfirmSheet visible={!!error} title={t('settings.error')} lines={error ? [error] : []} onClose={() => setError(undefined)} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    h: { ...t.headline, color: c.text },
    muted: { ...t.subhead, color: c.muted },
    danger: { ...t.callout, fontWeight: '500', color: c.danger },
    dangerCard: { padding: 0, overflow: 'hidden', marginTop: 32 },
    cardBody: { padding: 16, gap: 10 },
    mmIcon: { width: 22, height: 22, borderRadius: 5 },
    navRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
    navDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  }),
);
