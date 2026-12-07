import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { BannerSlot } from '@/components/BannerSlot';
import { Tap } from '@/components/Tap';
import { makeStyles } from '@/lib/theme';
import { dismissUndo, useUndo } from '@/lib/undo';

const SHOWN_MS = 5000;

/**
 * «Операция удалена · Отменить»: deleting asks nothing, a tap here within a few seconds brings it back.
 * A swipe down sends it away without undoing. At the bottom, under the thumb (wave 13; it was at the top).
 */
export function UndoBanner() {
  const undo = useUndo();
  const { t } = useTranslation();
  const s = useStyles();

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(dismissUndo, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  if (!undo) return null;

  return (
    <BannerSlot key={undo.key} onAway={dismissUndo}>
        <Tap
          scaleTo={0.97}
          onPress={() => {
            dismissUndo();
            undo.run();
          }}
          accessibilityRole="button"
          style={s.banner}>
          <Text style={s.text} numberOfLines={1}>
            {undo.text}
          </Text>
          <Text style={s.action}>{t('common.undo')}</Text>
        </Tap>
    </BannerSlot>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 18,
      // the app's inverted color: on a screen of cards a plain surface melts into the interface
      backgroundColor: c.accent,
      shadowColor: c.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    text: { ...t.callout, fontWeight: '500', color: c.onAccent, flex: 1 },
    action: { ...t.callout, fontWeight: '700', color: c.onAccent, textDecorationLine: 'underline' },
  }),
);
