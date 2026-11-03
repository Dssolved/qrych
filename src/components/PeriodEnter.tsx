import { type ReactNode, useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { PERIOD_DURATION, PERIOD_SHIFT } from '@/lib/motion';

/**
 * Content of a new month or period, sliding in from the side it came from with a fade. Give it a
 * `key` of the period, so a new period mounts a new one. It mounts already shifted and transparent
 * and starts the animation (on the UI thread) only once the new content is really on screen: after
 * its first layout and two more frames. Starting right after the React commit was too early for a
 * long month: the UI thread was still mounting ~50 list items, and the whole 200 ms animation ran
 * out before the first frame was shown, so the month just appeared.
 * dir: 1 = the next period (comes from the right), −1 = the previous one, 0 = no animation.
 * onEntered: called when the animation is over (at once for dir 0), e.g. to render the rest.
 *
 * Plain shared values instead of a Reanimated `entering` layout animation: the layout animation
 * did not play on the phone for content committed by a deferred render.
 */
export function PeriodEnter({
  dir,
  style,
  children,
  onEntered,
}: {
  dir: -1 | 0 | 1;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  onEntered?: () => void;
}) {
  const progress = useSharedValue(dir === 0 ? 1 : 0);
  const started = useRef(false);
  const pending = useRef<{ frame?: number; timer?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    const p = pending.current;
    return () => {
      if (p.frame != null) cancelAnimationFrame(p.frame);
      if (p.timer != null) clearTimeout(p.timer);
    };
  }, []);

  const onLayout = () => {
    if (started.current) return;
    started.current = true;
    pending.current.frame = requestAnimationFrame(() => {
      pending.current.frame = requestAnimationFrame(() => {
        if (dir !== 0) progress.set(withTiming(1, { duration: PERIOD_DURATION, easing: Easing.out(Easing.cubic) }));
        if (onEntered) pending.current.timer = setTimeout(onEntered, dir === 0 ? 0 : PERIOD_DURATION);
      });
    });
  };

  const anim = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateX: (1 - progress.get()) * dir * PERIOD_SHIFT }],
  }));
  return (
    <Animated.View style={[style, anim]} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
}
