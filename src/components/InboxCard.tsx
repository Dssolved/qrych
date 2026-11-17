import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { CARD_BORDER, LIST_INSET, ROW_PADDING } from '@/components/listLayout';
import { Tap } from '@/components/Tap';
import { inboxCount } from '@/db/inbox';
import { useDbQuery } from '@/db/useDbQuery';
import { collectorAvailable } from '@/lib/kaspiNotifications';
import { openScreen } from '@/lib/nav';
import { makeStyles, usePalette } from '@/lib/theme';

/**
 * «Входящие · 3 из Kaspi ждут решения»: on the main screen where the backup card sits, only while
 * something waits. Android only — iOS gives no access to another app's notifications.
 */
export function InboxCard() {
  if (!collectorAvailable) return null;
  return <Card />;
}

function Card() {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const count = useDbQuery(inboxCount, ['bank_notifications']);
  if (!count) return null;
  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={s.wrap}>
      <Tap highlight onPress={() => openScreen('/inbox')} accessibilityRole="button" style={s.card}>
        <Icon name="inbox" size={22} color={c.accent} />
        <View style={s.lines}>
          <Text style={s.title}>{t('inbox.cardTitle')}</Text>
          <Text style={s.text}>{t('inbox.card', { count })}</Text>
        </View>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // the backup card's place and shape
    wrap: { marginHorizontal: LIST_INSET, marginTop: 6, borderRadius: 18, overflow: 'hidden' },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: CARD_BORDER + ROW_PADDING, paddingVertical: 12, backgroundColor: c.surface },
    lines: { flex: 1, gap: 2 },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    text: { ...t.footnote, color: c.muted },
  }),
);
