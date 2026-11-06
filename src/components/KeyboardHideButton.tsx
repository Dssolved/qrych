import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, StyleSheet } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';

/**
 * iOS: a small button above the keyboard that hides it, for forms where a tap on empty space would
 * land on something. Floats over the screen, so the screen must reach the bottom of the window.
 * Not InputAccessoryView: React Native has deprecated it. Android has its system back.
 */
export function KeyboardHideButton() {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (Platform.OS !== 'ios' || height === 0) return null;
  return (
    <Animated.View entering={FadeIn.duration(150)} style={[s.wrap, { bottom: height + 8 }]}>
      <Tap onPress={() => Keyboard.dismiss()} scaleTo={0.9} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.hideKeyboard')} style={s.button}>
        <Icon name="keyboardHide" size={22} color={c.text} />
      </Tap>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    wrap: { position: 'absolute', right: 12 },
    button: {
      width: 44,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surfaceAlt,
      borderWidth: 1,
      borderColor: c.border,
    },
  }),
);
