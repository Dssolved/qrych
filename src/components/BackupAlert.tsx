import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { type BackupAlert as Alert, backupAlert } from '@/lib/backupSchedule';
import { openScreen } from '@/lib/nav';
import { type BackupAlertLook, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

/** The backup problem to show, if any; in QRych Dev the settings can fake one to compare the looks. */
export function useBackupAlert(): Alert {
  const s = useSettings();
  if (__DEV__ && s.devBackupAlert !== 'real') return s.devBackupAlert === 'folderLost' ? { kind: 'folderLost' } : { kind: 'failing', days: 3 };
  return backupAlert(s);
}

/** Where the alert shows: being chosen in QRych Dev. */
export function useBackupAlertLook(): BackupAlertLook {
  const look = useSettings().devBackupLook;
  return __DEV__ ? look : 'card';
}

/** «Бэкапы не сохраняются» / «Бэкапа нет уже 3 дня»: the title and what to do. */
export function useBackupAlertText(alert: Alert) {
  const { t } = useTranslation();
  if (!alert) return null;
  if (alert.kind === 'folderLost') return { title: t('backupAlert.lostTitle'), text: t('backupAlert.lostText') };
  return {
    title: alert.days === null ? t('backupAlert.neverTitle') : t('backupAlert.failingTitle', { count: alert.days }),
    text: t('backupAlert.failingText'),
  };
}

/**
 * On the main screen, between the month and its summary: stays until the backup works again
 * (nothing to swipe away — a quiet failure is what it is here to end). Tap opens the backup settings.
 */
export function BackupAlert() {
  const alert = useBackupAlert();
  const look = useBackupAlertLook();
  if (!alert || look === 'badge') return null;
  return <AlertView alert={alert} look={look} />;
}

function AlertView({ alert, look }: { alert: NonNullable<Alert>; look: 'card' | 'strip' }) {
  const c = usePalette();
  const s = useStyles();
  const { title, text } = useBackupAlertText(alert)!;
  const open = () => openScreen('/backup');
  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={look === 'card' ? s.cardWrap : undefined}>
      {look === 'card' ? (
        <Tap highlight onPress={open} accessibilityRole="button" style={s.card}>
          <Icon name="warning" size={22} color={c.warning} />
          <View style={s.lines}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.text}>{text}</Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      ) : (
        <Tap highlight onPress={open} accessibilityRole="button" accessibilityHint={text} style={s.strip}>
          <Icon name="warning" size={18} color={c.warning} />
          <Text style={s.stripText} numberOfLines={1}>
            {title}
          </Text>
          <Icon name="chevronRight" size={18} color={c.warning} />
        </Tap>
      )}
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // on the summary's grid; the ripple stays inside the rounded card
    cardWrap: { marginHorizontal: 16, marginTop: 6, borderRadius: 18, overflow: 'hidden' },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.surface },
    lines: { flex: 1, gap: 2 },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    text: { ...t.footnote, color: c.muted },
    strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6 },
    stripText: { ...t.footnote, fontWeight: '600', color: c.warning, flexShrink: 1 },
  }),
);
