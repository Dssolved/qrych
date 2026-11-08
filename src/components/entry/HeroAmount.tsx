import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { makeStyles, usePalette } from '@/lib/theme';

/**
 * The amount, the same size on every step. The "saved" notice floats above it, outside the
 * layout, so it never pushes the amount.
 */
export function HeroAmount({
  text,
  empty,
  notice,
  onPress,
  onRowLayout,
}: {
  text: string;
  empty: boolean;
  notice?: { text: string; at: number };
  onPress?: () => void;
  onRowLayout: (y: number) => void;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    // the whole width: the notice above takes it, and a short amount like "0" must not squeeze it
    <View style={s.wrap} onLayout={(e) => onRowLayout(e.nativeEvent.layout.y)}>
      {notice && <SavedNotice key={notice.at} text={notice.text} />}
      <Tap onPress={onPress} disabled={!onPress} scaleTo={0.97}>
        <View style={s.amountRow}>
          {/* neutral while typing: red and green are for the list */}
          <Text style={[s.amount, { color: empty ? c.faint : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {text}
          </Text>
          <Text style={s.currency}>₸</Text>
        </View>
      </Tap>
    </View>
  );
}

/** "✓ Сохранено · 700 ₸" after "+": fades in with a small rise, stays 3.5 s (also while the next amount is typed), fades out. */
function SavedNotice({ text }: { text: string }) {
  const s = useStyles();
  const c = usePalette();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withSequence(withTiming(1, { duration: 150 }), withDelay(3500, withTiming(0, { duration: 250 }))));
  }, [shown]);
  const anim = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateY: (1 - shown.get()) * 6 }] }));
  return (
    <Animated.View style={[s.savedWrap, anim]} pointerEvents="none">
      <View style={s.saved}>
      <Icon name="done" size={18} color={c.income} />
      <Text style={s.savedText} numberOfLines={1}>
        {text}
      </Text>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { alignSelf: 'stretch' },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    // above the amount, out of the layout
    savedWrap: { position: 'absolute', bottom: '100%', left: 0, right: 0, alignItems: 'center', marginBottom: 8 },
    saved: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: c.surface,
    },
    savedText: { ...t.callout, fontWeight: '500', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
