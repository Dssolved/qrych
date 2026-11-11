import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { SwipeAway } from '@/components/SwipeAway';
import { Tap } from '@/components/Tap';
import { dismissResolved, useResolved } from '@/db/receiptChecks';
import { openScreen } from '@/lib/nav';
import { shortStoreName } from '@/lib/stores';
import { useUndo } from '@/lib/undo';
import { makeStyles, usePalette } from '@/lib/theme';

const SHOWN_MS = 6000;

/**
 * «MAGNUM CASH&CARRY / Чек разобран · 8 позиций»: a receipt OFD gave while the user was elsewhere. Tap opens it,
 * a swipe up sends it away. Waits while «Отменить» is up: the same place, and undo cannot wait.
 */
export function ResolvedBanner() {
  const queued = useResolved();
  const undo = useUndo();
  const resolved = undo ? null : queued;
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();

  useEffect(() => {
    if (!resolved) return;
    const timer = setTimeout(dismissResolved, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [resolved]);

  if (!resolved) return null;
  const items = t('resolved.items', { count: resolved.items });

  return (
    <Animated.View
      key={resolved.id}
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      // at the top: the bottom belongs to the scan and add buttons
      style={[s.wrap, { top: insets.top + 8 }]}>
      <SwipeAway onAway={dismissResolved}>
        <Tap
          scaleTo={0.97}
          onPress={() => {
            dismissResolved();
            openScreen(`/transaction/${resolved.id}`);
          }}
          style={s.banner}>
          <Icon name="check" size={22} color={c.income} />
          {/* the store on a line of its own, cut if it must: whether it worked and how many items always show */}
          <View style={s.lines}>
            <Text style={s.text} numberOfLines={1}>
              {resolved.store ? shortStoreName(resolved.store) : t('resolved.done')}
            </Text>
            <Text style={s.muted} numberOfLines={1}>
              {resolved.store ? `${t('resolved.done')} · ${items}` : items}
            </Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      </SwipeAway>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 16, right: 16 },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.surfaceAlt,
      // the same shadow on iPhone as «Отменить» has: without it the banner melts into the cards there
      shadowColor: c.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    lines: { flex: 1, gap: 2 },
    text: { ...t.callout, fontWeight: '600', color: c.text },
    muted: { ...t.footnote, color: c.muted },
  }),
);
