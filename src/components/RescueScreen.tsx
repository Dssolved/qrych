import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { Button } from '@/components/ui';
import { hasFolderBackup, shareDatabaseFile, shareFolderBackup, shareRescueBackup } from '@/db/backupFiles';
import { getSettings, updateSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

export type RescueAction = {
  label: string;
  icon: IconName;
  run: () => Promise<unknown> | void;
  primary?: boolean;
};

/**
 * The screen of last resort: an error took the app down, or the database could not be migrated.
 * Centered: a warning sign, what happened in plain words, that the data is still there, and big
 * buttons for the ways out (chosen 2026-11-11 over a settings-like list and plain links). It
 * uses only the palette, the type scale and translations — nothing that reads the database, so it
 * still shows when the database is what broke. The error text is small, at the bottom, and can be
 * sent on with the system share sheet.
 */
export function RescueScreen({ title, text, actions, error }: { title: string; text: string; actions: RescueAction[]; error: string }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (a: RescueAction) => {
    setBusy(true);
    setFailed(false);
    try {
      await a.run();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const shareError = () => Share.share({ message: `QRych\n${title}\n\n${error}` }).catch(() => {});

  const errorBlock = (
    <Tap onPress={shareError} accessibilityRole="button" accessibilityHint={t('rescue.shareError')} style={s.errorBox}>
      <Text style={s.errorLabel}>{t('rescue.details')}</Text>
      <Text style={s.errorText} numberOfLines={4} selectable>
        {error}
      </Text>
    </Tap>
  );
  const failedLine = failed && <Text style={s.failed}>{t('rescue.failed')}</Text>;

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={s.fill} />
      <View style={s.badge}>
        <Icon name="warning" size={32} color={c.warning} />
      </View>
      <Text style={[s.title, s.center]}>{title}</Text>
      <Text style={[s.lead, s.center]}>{text}</Text>
      <View style={s.buttons}>
        {actions.map((a) => (
          <Button key={a.label} title={a.label} icon={a.icon} variant={a.primary ? 'primary' : 'secondary'} disabled={busy} onPress={() => run(a)} />
        ))}
      </View>
      {failedLine}
      <View style={s.fill} />
      {errorBlock}
    </ScrollView>
  );
}

const errorText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** The database could not be migrated: the app stops here, the data is shared out as files. */
export function MigrationFailedScreen({ error }: { error: unknown }) {
  const { t } = useTranslation();
  // read once: the folder does not change while this screen is up
  const [folderBackup] = useState(hasFolderBackup);
  const actions: RescueAction[] = [
    { label: t('rescue.shareDatabase'), icon: 'share', run: shareDatabaseFile, primary: true },
    ...(folderBackup
      ? [{ label: t('rescue.shareLastBackup'), icon: 'unarchive' as const, run: shareFolderBackup }]
      : []),
    // QRych Dev: the screen was faked from settings, this takes it away
    ...(__DEV__ && getSettings().devFailMigration
      ? [{ label: 'Close (dev)', icon: 'close' as const, run: () => updateSettings({ devFailMigration: false }) }]
      : []),
  ];
  return <RescueScreen title={t('rescue.migrationTitle')} text={t('rescue.migrationText')} actions={actions} error={errorText(error)} />;
}

/** An error while drawing took the app down: try again, or save the data first. */
export function CrashScreen({ error, retry }: { error: unknown; retry: () => Promise<void> }) {
  const { t } = useTranslation();
  const actions: RescueAction[] = [
    { label: t('rescue.retry'), icon: 'refresh', run: retry, primary: true },
    { label: t('rescue.saveBackup'), icon: 'share', run: shareRescueBackup },
  ];
  return <RescueScreen title={t('rescue.crashTitle')} text={t('rescue.crashText')} actions={actions} error={errorText(error)} />;
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    fill: { flexGrow: 1 },
    center: { textAlign: 'center' },
    content: { flexGrow: 1, paddingHorizontal: 24, gap: 14, alignItems: 'stretch' },
    badge: {
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 24,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    title: { ...t.title, color: c.text },
    lead: { ...t.body, color: c.muted },
    buttons: { gap: 10, marginTop: 10 },
    failed: { ...t.subhead, color: c.danger },
    errorBox: { backgroundColor: c.surface, borderRadius: 14, padding: 12, gap: 4 },
    errorLabel: { ...t.caption, color: c.muted },
    errorText: { ...t.footnote, color: c.muted },
  }),
);
