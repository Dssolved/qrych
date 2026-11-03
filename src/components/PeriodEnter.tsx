import { type ReactNode, useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { PERIOD_DURATION, PERIOD_SHIFT } from '@/lib/motion';

/**
 * Content of a new month or period, sliding in from the side it came from with a fade. Give it a
 * `key` of the period, so a new period mounts a new one. It mounts already shifted and transparent
 * (the first frame never flashes the final state) and starts animating in an effect, i.e. after
 * React has committed the new month; the animation itself runs on the UI thread.
 * dir: 1 = the next period (comes from the right), −1 = the previous one, 0 = no animation.
 *
 * Plain shared values instead of a Reanimated `entering` layout animation: the layout animation
 * did not play on the phone for content committed by a deferred render (see DECISIONS).
 */
export function PeriodEnter({ dir, style, children }: { dir: -1 | 0 | 1; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const progress = useSharedValue(dir === 0 ? 1 : 0);
  useEffect(() => {
    progress.set(withTiming(1, { duration: PERIOD_DURATION, easing: Easing.out(Easing.cubic) }));
  }, [progress]);
  const anim = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateX: (1 - progress.get()) * dir * PERIOD_SHIFT }],
  }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}
