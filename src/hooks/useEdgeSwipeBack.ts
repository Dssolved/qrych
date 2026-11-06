import { useMemo } from 'react';
import { PanResponder, Platform } from 'react-native';

import { isEdgeSwipe, swipeStep } from '@/lib/swipe';

/**
 * iOS: a swipe from the left edge steps back, for a screen presented as a sheet, which has no such
 * gesture of its own. Android has its system back. Returns handlers for the screen's root view.
 */
export function useEdgeSwipeBack(onBack: () => void) {
  const responder = useMemo(
    () =>
      PanResponder.create({
        // x0 is still 0 before the responder is granted, so the start point is moveX − dx
        onMoveShouldSetPanResponderCapture: (_, g) => isEdgeSwipe(g, g.moveX - g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (swipeStep(g) === -1) onBack();
        },
      }),
    [onBack],
  );
  return Platform.OS === 'ios' ? responder.panHandlers : undefined;
}
