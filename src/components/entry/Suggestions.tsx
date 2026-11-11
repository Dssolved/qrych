import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Tap } from '@/components/Tap';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { makeStyles } from '@/lib/theme';

/** suggestion rows come and go: what is below them slides instead of jumping */
export const ROW_LAYOUT = LinearTransition.duration(150);

export type SuggestionChip = { label: string; apply: () => void; color?: string };

/** A row of suggestion chips; appears and goes with a short fade, the rows below slide (layout) instead of jumping. */
export function Suggestions({ chips, inset }: { chips: SuggestionChip[]; inset?: boolean }) {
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
            <Text style={[s.suggestionText, chip.color ? { color: chip.color } : undefined]} numberOfLines={1}>
              {chip.label}
            </Text>
          </Tap>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

/**
 * iOS: the suggestions right above the keyboard, for a long form where the field may sit low and grow.
 * Floats over the screen, so the screen must reach the bottom of the window.
 */
export function KeyboardSuggestions({ chips }: { chips: SuggestionChip[] }) {
  const s = useStyles();
  // from react-native-keyboard-controller, like the rest of the app: one source of the keyboard's height (D2)
  const height = useKeyboardState((k) => (k.isVisible ? k.height : 0));
  if (height === 0 || chips.length === 0) return null;
  return (
    <View style={[s.bar, { bottom: height }]}>
      <Suggestions chips={chips} />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    bar: { position: 'absolute', left: 0, right: 0, paddingLeft: 12, paddingRight: 64, paddingVertical: 8, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    chips: { gap: 6 },
    chipsInset: { paddingHorizontal: 14, paddingBottom: 10 },
    suggestion: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: c.surfaceAlt, maxWidth: 240 },
    suggestionText: { ...t.subhead, color: c.text },
  }),
);
