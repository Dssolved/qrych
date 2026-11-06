import { ScrollView, StyleSheet, Text } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Tap } from '@/components/Tap';
import { makeStyles } from '@/lib/theme';

/** suggestion rows come and go: what is below them slides instead of jumping */
export const ROW_LAYOUT = LinearTransition.duration(150);

/** A row of suggestion chips; appears and goes with a short fade, the rows below slide (layout) instead of jumping. */
export function Suggestions({ chips, inset }: { chips: { label: string; apply: () => void }[]; inset?: boolean }) {
  const s = useStyles();
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} layout={ROW_LAYOUT}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={[s.chips, inset && s.chipsInset]}>
        {chips.map((chip) => (
          <Tap key={chip.label} onPress={chip.apply} scaleTo={0.95} style={s.suggestion}>
            <Text style={s.suggestionText} numberOfLines={1}>
              {chip.label}
            </Text>
          </Tap>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    chips: { gap: 6 },
    chipsInset: { paddingHorizontal: 14, paddingBottom: 10 },
    suggestion: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: c.surfaceAlt, maxWidth: 240 },
    suggestionText: { ...t.subhead, color: c.text },
  }),
);
