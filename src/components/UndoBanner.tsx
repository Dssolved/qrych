import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from '@/components/Tap';
import { makeStyles } from '@/lib/theme';
import { dismissUndo, useUndo } from '@/lib/undo';

const SHOWN_MS = 5000;
/** a question needs reading: longer than «Отменить» */
const OFFER_MS = 8000;

/** «Операция удалена · Отменить»: deleting asks nothing, a tap here within a few seconds brings it back. */
export function UndoBanner() {
  const undo = useUndo();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const s = useStyles();

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(dismissUndo, undo.action ? OFFER_MS : SHOWN_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  if (!undo) return null;

  return (
    <Animated.View
      key={undo.key}
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      // at the top, like the receipt banner: the bottom belongs to the scan and add buttons
      style={[s.wrap, { top: insets.top + 8 }]}>
      <Tap
        scaleTo={0.97}
        onPress={() => {
          dismissUndo();
          undo.run();
        }}
        accessibilityRole="button"
        style={s.banner}>
        <Text style={s.text} numberOfLines={undo.action ? 2 : 1}>
          {undo.text}
        </Text>
        <Text style={s.action}>{undo.action ?? t('common.undo')}</Text>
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
      // the app's inverted color: on a screen of cards a plain surface melts into the interface
      backgroundColor: c.accent,
      shadowColor: '#000',
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    text: { ...t.callout, fontWeight: '500', color: c.onAccent, flex: 1 },
    action: { ...t.callout, fontWeight: '700', color: c.onAccent, textDecorationLine: 'underline' },
  }),
);
