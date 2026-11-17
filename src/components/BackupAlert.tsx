import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { CARD_BORDER, LIST_INSET, ROW_PADDING } from '@/components/listLayout';
import { Tap } from '@/components/Tap';
import { type BackupAlert as Alert, backupAlert } from '@/lib/backupSchedule';
import { openScreen } from '@/lib/nav';
import { useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

/** The backup problem to show, if any; in QRych Dev the settings can fake one. */
export function useBackupAlert(): Alert {
  const s = useSettings();
  if (__DEV__ && s.devBackupAlert !== 'real') return s.devBackupAlert === 'folderLost' ? { kind: 'folderLost' } : { kind: 'failing', days: 3 };
  return backupAlert(s);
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
 * A card on the main screen, between the month and its summary (chosen over a one-line strip and a
 * badge on the Settings tab, 2026-11-10). It stays until the backup works again — nothing to swipe
 * away, a quiet failure is what it is here to end. Tap opens the backup settings.
 */
export function BackupAlert() {
  const alert = useBackupAlert();
  const words = useBackupAlertText(alert);
  const c = usePalette();
  const s = useStyles();
  if (!words) return null;
  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={s.wrap}>
      <Tap highlight onPress={() => openScreen('/backup')} accessibilityRole="button" style={s.card}>
        <Icon name="warning" size={22} color={c.warning} />
        <View style={s.lines}>
          <Text style={s.title}>{words.title}</Text>
          <Text style={s.text}>{words.text}</Text>
        </View>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // on the summary's grid; the ripple stays inside the rounded card
    wrap: { marginHorizontal: LIST_INSET, marginTop: 6, borderRadius: 18, overflow: 'hidden' },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: CARD_BORDER + ROW_PADDING, paddingVertical: 12, backgroundColor: c.surface },
    lines: { flex: 1, gap: 2 },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    text: { ...t.footnote, color: c.muted },
  }),
);
