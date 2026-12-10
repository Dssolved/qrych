import { useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';

/**
 * What is wrong with what was entered («Больше, чем осталось», «Введите сумму»): a soft red note with a warning sign,
 * where the eye already is — right above the keypad or the form, not a bare red line at the bottom of the screen
 * (Артём, 2026-12-10). A short buzz when it appears.
 */
export function Problem({ text }: { text: string | undefined }) {
  const c = usePalette();
  const s = useStyles();
  useEffect(() => {
    if (text) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [text]);
  if (!text) return null;
  return (
    <Animated.View key={text} entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={[s.note, { backgroundColor: `${c.danger}1F` }]} accessibilityRole="alert">
      <Icon name="warning" size={18} color={c.danger} />
      <Text style={s.text}>{text}</Text>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    note: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, maxWidth: '100%' },
    text: { ...t.subhead, fontWeight: '500', color: c.danger, flexShrink: 1 },
  }),
);
