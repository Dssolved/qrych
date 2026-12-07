// A banner pushed away by a finger (down from the bottom, up from the top): it goes without doing anything, a tap still does what it does.
// PanResponder + Reanimated, like SortableList: no gesture library, nothing native to rebuild.
import { type ReactNode, useMemo } from 'react';
import { PanResponder, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** Far enough up, or flicked up fast enough: away. */
const AWAY_DY = -24;
const AWAY_VY = -0.4;
const AWAY_MS = 180;

export function SwipeAway({
  onAway,
  down = false,
  style,
  children,
}: {
  onAway: () => void;
  /** the banner stands at the bottom: it goes down */
  down?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const dy = useSharedValue(0);
  // the drag as if the banner went up: the same thresholds both ways
  const sign = down ? -1 : 1;

  const responder = useMemo(
    () =>
      PanResponder.create({
        // only a vertical drag is ours: a tap goes to the banner itself
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        // up follows the finger, down only gives a little
        onPanResponderMove: (_, g) => {
          const up = g.dy * sign;
          dy.set(sign * (up < 0 ? up : up / 4));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy * sign < AWAY_DY || g.vy * sign < AWAY_VY) {
            dy.set(
              withTiming(-160 * sign, {
                duration: AWAY_MS,
                easing: Easing.in(Easing.quad),
              }),
            );
            setTimeout(onAway, AWAY_MS);
          } else {
            dy.set(
              withTiming(0, {
                duration: 200,
                easing: Easing.out(Easing.cubic),
              }),
            );
          }
        },
        onPanResponderTerminate: () => dy.set(withTiming(0, { duration: 200 })),
      }),
    [dy, onAway, sign],
  );

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: dy.get() }],
    opacity: 1 + Math.min(0, dy.get() * sign) / 160,
  }));

  return (
    <Animated.View style={[style, animated]} {...responder.panHandlers}>
      {children}
    </Animated.View>
  );
}
