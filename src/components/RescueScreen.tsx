import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { Button } from '@/components/ui';
import { hasFolderBackup, shareDatabaseFile, shareFolderBackup, shareRescueBackup } from '@/db/backupFiles';
import { getSettings, updateSettings, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

export type RescueAction = {
  label: string;
  /** what happens, under the label (the «screen» look) */
  hint?: string;
  icon: IconName;
  run: () => Promise<unknown> | void;
  primary?: boolean;
};

/** QRych Dev compares three looks; the real app shows the chosen one. */
export const RESCUE_LOOKS = ['calm', 'screen', 'plain'] as const;
export type RescueLook = (typeof RESCUE_LOOKS)[number];

/**
 * The screen of last resort: an error took the app down, or the database could not be migrated.
 * It says what happened in plain words, that the data is still there, and offers ways out. It
 * uses only the palette, the type scale and translations — nothing that reads the database, so it
 * still shows when the database is what broke. The error text is small, at the bottom, and can be
 * sent on with the system share sheet.
 */
export function RescueScreen({ title, text, actions, error }: { title: string; text: string; actions: RescueAction[]; error: string }) {
  const look = useSettings().devRescueLook;
  const shown: RescueLook = __DEV__ ? look : 'calm';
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

  if (shown === 'screen') {
    return (
      <ScrollView style={s.screen} contentContainerStyle={[s.screenContent, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.largeTitle}>{title}</Text>
        <Text style={s.lead}>{text}</Text>
        <View style={s.card}>
          {actions.map((a, i) => (
            <Tap key={a.label} highlight disabled={busy} onPress={() => run(a)} style={[s.row, i > 0 && s.rowDivider]}>
              <Icon name={a.icon} size={24} color={a.primary ? c.accent : c.text} />
              <View style={s.rowLines}>
                <Text style={s.rowTitle}>{a.label}</Text>
                {a.hint && <Text style={s.rowHint}>{a.hint}</Text>}
              </View>
              <Icon name="chevronRight" size={22} color={c.faint} />
            </Tap>
          ))}
        </View>
        {failedLine}
        {errorBlock}
      </ScrollView>
    );
  }

  if (shown === 'plain') {
    return (
      <ScrollView style={s.screen} contentContainerStyle={[s.screenContent, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.lead}>{text}</Text>
        <View style={s.links}>
          {actions.map((a) => (
            <Tap key={a.label} disabled={busy} onPress={() => run(a)} accessibilityRole="button" style={s.link}>
              <Text style={[s.linkText, a.primary && { color: c.accent }]}>{a.label}</Text>
            </Tap>
          ))}
        </View>
        {failedLine}
        <View style={s.fill} />
        {errorBlock}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.calmContent, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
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
    { label: t('rescue.shareDatabase'), hint: t('rescue.shareDatabaseHint'), icon: 'share', run: shareDatabaseFile, primary: true },
    ...(folderBackup
      ? [{ label: t('rescue.shareLastBackup'), hint: t('rescue.shareLastBackupHint'), icon: 'unarchive' as const, run: shareFolderBackup }]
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
    { label: t('rescue.saveBackup'), hint: t('rescue.saveBackupHint'), icon: 'share', run: shareRescueBackup },
  ];
  return <RescueScreen title={t('rescue.crashTitle')} text={t('rescue.crashText')} actions={actions} error={errorText(error)} />;
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    fill: { flexGrow: 1 },
    center: { textAlign: 'center' },
    screenContent: { flexGrow: 1, paddingHorizontal: 16, gap: 16 },
    calmContent: { flexGrow: 1, paddingHorizontal: 24, gap: 14, alignItems: 'stretch' },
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
    largeTitle: { ...t.largeTitle, color: c.text },
    title: { ...t.title, color: c.text },
    lead: { ...t.body, color: c.muted },
    buttons: { gap: 10, marginTop: 10 },
    card: { backgroundColor: c.surface, borderRadius: 18, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowLines: { flex: 1, gap: 2 },
    rowTitle: { ...t.headline, color: c.text },
    rowHint: { ...t.subhead, color: c.muted },
    links: { gap: 4, marginTop: 8 },
    link: { paddingVertical: 10 },
    linkText: { ...t.headline, color: c.text },
    failed: { ...t.subhead, color: c.danger },
    errorBox: { backgroundColor: c.surface, borderRadius: 14, padding: 12, gap: 4 },
    errorLabel: { ...t.caption, color: c.muted },
    errorText: { ...t.footnote, color: c.muted },
  }),
);
