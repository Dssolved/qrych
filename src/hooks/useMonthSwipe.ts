import { useMemo } from 'react';
import { PanResponder, useWindowDimensions } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { dragOffset, isMonthSwipe, swipeStep } from '@/lib/swipe';

/**
 * Swipe left / right to step to the next / previous month (or period). Built on PanResponder, no
 * gesture library. It claims the touch in the capture phase only once the move is clearly
 * sideways, so vertical scrolling and taps on rows stay as they were; once claimed, the native
 * scroll view is blocked until the finger lifts. Returns handlers for the screen's root view and
 * a style that lets the content follow the finger a little.
 */
export function useMonthSwipe(onStep: (delta: -1 | 1) => void) {
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);

  // callers pass a callback that only uses state setters, so React Compiler keeps it (and the
  // responder) stable across renders; a re-render mid-swipe does not reset the gesture
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => isMonthSwipe(g, g.x0, width),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => offset.set(dragOffset(g.dx)),
        onPanResponderRelease: (_, g) => {
          offset.set(withSpring(0, { damping: 20, stiffness: 240 }));
          const delta = swipeStep(g);
          if (delta !== 0) onStep(delta);
        },
        onPanResponderTerminate: () => offset.set(withSpring(0, { damping: 20, stiffness: 240 })),
      }),
    [onStep, width, offset],
  );

  const follow = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  return { handlers: responder.panHandlers, follow };
}
