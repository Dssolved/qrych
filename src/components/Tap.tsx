import { Pressable, type PressableProps, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { usePalette } from '@/lib/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** how much the element shrinks while pressed; 1 = not at all (rows) */
  scaleTo?: number;
  /** fade in a soft tint while pressed (rows, tiles) */
  highlight?: boolean;
};

/** Pressable with a soft spring scale and tint instead of the hard Android ripple. */
export function Tap({ style, scaleTo = 0.96, highlight = false, children, onPressIn, onPressOut, ...rest }: Props) {
  const c = usePalette();
  const pressed = useSharedValue(0);

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * pressed.get() }],
  }));
  const tintStyle = useAnimatedStyle(() => ({ opacity: pressed.get() }));

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        pressed.set(withTiming(1, { duration: 90 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.set(withSpring(0, { damping: 18, stiffness: 260 }));
        onPressOut?.(e);
      }}
      style={[style, scaleStyle]}>
      {(state) => (
        <>
          {highlight && (
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.ripple }, tintStyle]} />
          )}
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </AnimatedPressable>
  );
}
