import { useMemo } from 'react';
import { PanResponder, useWindowDimensions } from 'react-native';

import { isMonthSwipe, swipeStep } from '@/lib/swipe';

/**
 * Swipe left / right to step to the next / previous month (or period). Built on PanResponder, no
 * gesture library. It claims the touch in the capture phase only once the move is clearly
 * sideways, so vertical scrolling and taps on rows stay as they were; once claimed, the native
 * scroll view is blocked until the finger lifts. The step happens on release; nothing moves while
 * the finger is down (following the finger lagged while the JS thread rendered the new month).
 * Returns handlers for the screen's root view.
 */
export function useMonthSwipe(onStep: (delta: -1 | 1) => void) {
  const { width } = useWindowDimensions();
  // callers pass a callback that only uses state setters, so React Compiler keeps it (and the
  // responder) stable across renders; a re-render mid-swipe does not reset the gesture
  const responder = useMemo(
    () =>
      PanResponder.create({
        // x0 is still 0 before the responder is granted, so the start point is moveX − dx
        onMoveShouldSetPanResponderCapture: (_, g) => isMonthSwipe(g, g.moveX - g.dx, width),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          const delta = swipeStep(g);
          if (delta !== 0) onStep(delta);
        },
      }),
    [onStep, width],
  );
  return responder.panHandlers;
}
