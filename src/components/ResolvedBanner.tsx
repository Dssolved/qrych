import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { dismissResolved, useResolved } from '@/db/receiptChecks';
import { openScreen } from '@/lib/nav';
import { makeStyles, usePalette } from '@/lib/theme';

const SHOWN_MS = 6000;

/** «Чек Small разобран · 8 позиций»: a receipt OFD gave while the user was elsewhere. Tap opens it. */
export function ResolvedBanner() {
  const resolved = useResolved();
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
  const title = resolved.store ? t('resolved.title', { store: resolved.store }) : t('resolved.titleNoStore');

  return (
    <Animated.View
      key={resolved.id}
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      // at the top: the bottom belongs to the scan and add buttons
      style={[s.wrap, { top: insets.top + 8 }]}>
      <Tap
        scaleTo={0.97}
        onPress={() => {
          dismissResolved();
          openScreen(`/transaction/${resolved.id}`);
        }}
        style={s.banner}>
        <Icon name="check" size={22} color={c.income} />
        <Text style={s.text} numberOfLines={2}>
          {title}
          <Text style={s.muted}> · {t('resolved.items', { count: resolved.items })}</Text>
        </Text>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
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
      elevation: 8,
    },
    text: { ...t.callout, fontWeight: '500', color: c.text, flex: 1 },
    muted: { fontWeight: '400', color: c.muted },
  }),
);
