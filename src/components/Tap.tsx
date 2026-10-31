import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { usePalette } from '@/lib/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** how much the element shrinks while pressed; 1 = not at all */
  scaleTo?: number;
  /**
   * Rows, tiles, keys: a soft native ripple instead of the scale. Rendered by the system, so
   * screens with dozens of them (keypad, category grid, lists) stay cheap to mount.
   */
  highlight?: boolean;
};

/** Pressable with soft feedback: native ripple for dense elements, spring scale for buttons. */
export function Tap({ highlight = false, ...props }: Props) {
  return highlight ? <RippleTap {...props} /> : <ScaleTap {...props} />;
}

function RippleTap({ style, scaleTo: _scaleTo, ...rest }: Omit<Props, 'highlight'>) {
  const c = usePalette();
  return (
    <Pressable
      {...rest}
      // the ripple is clipped by the nearest parent with overflow: hidden and rounded corners
      android_ripple={{ color: c.ripple, foreground: true }}
      style={({ pressed }) => [style, Platform.OS !== 'android' && pressed && { opacity: 0.7 }]}
    />
  );
}

function ScaleTap({ style, scaleTo = 0.96, onPressIn, onPressOut, ...rest }: Omit<Props, 'highlight'>) {
  const pressed = useSharedValue(0);
  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * pressed.get() }],
  }));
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
      style={[style, scaleStyle]}
    />
  );
}
