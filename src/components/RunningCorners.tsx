// Four QR corners with a light running round them clockwise: the one sign for «чек грузится» — on the camera
// while OFD answers, on the receipt screen, in the list row. Still, they are a plain frame (the camera's guide).
import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

/** One lap round the four corners. */
const LAP_MS = 1100;
/** How dim a corner is when the light is away from it. */
const DIM = 0.3;

const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;
type Corner = (typeof CORNERS)[number];

type Props = {
  size: number;
  color: string;
  running: boolean;
  /** corner arm length; a third of the size by default */
  arm?: number;
  thickness?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function RunningCorners({ size, color, running, arm = Math.round(size / 3), thickness = 2, radius = 4, style }: Props) {
  const reduced = useReducedMotion();
  // 0 → 4: where the light is, in corners
  const lap = useSharedValue(0);
  // 0 still, 1 running: the corners fade in and out of the run instead of jumping
  const on = useSharedValue(0);

  useEffect(() => {
    if (running && !reduced) {
      lap.set(0);
      lap.set(withRepeat(withTiming(4, { duration: LAP_MS, easing: Easing.linear }), -1, false));
      on.set(withTiming(1, { duration: 150 }));
    } else {
      on.set(withTiming(0, { duration: 150 }, () => cancelAnimation(lap)));
    }
  }, [running, reduced, lap, on]);

  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none">
      {CORNERS.map((corner, i) => (
        <CornerView key={corner} corner={corner} index={i} lap={lap} on={on} arm={arm} thickness={thickness} radius={radius} color={color} />
      ))}
    </View>
  );
}

function CornerView({
  corner,
  index,
  lap,
  on,
  arm,
  thickness,
  radius,
  color,
}: {
  corner: Corner;
  index: number;
  lap: SharedValue<number>;
  on: SharedValue<number>;
  arm: number;
  thickness: number;
  radius: number;
  color: string;
}) {
  const animated = useAnimatedStyle(() => {
    // distance from the light, round the loop: 0 lit, ≥1 dim; the light trails a little behind itself
    const behind = (((lap.get() - index) % 4) + 4) % 4;
    const glow = Math.max(0, 1 - behind / 1.6);
    const opacity = DIM + (1 - DIM) * glow;
    return { opacity: 1 - on.get() * (1 - opacity) };
  });
  return <Animated.View style={[{ width: arm, height: arm, borderColor: color, ...shape(corner, thickness, radius) }, animated]} />;
}

function shape(corner: Corner, w: number, r: number): ViewStyle {
  switch (corner) {
    case 'tl':
      return { ...s.abs, top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: r };
    case 'tr':
      return { ...s.abs, top: 0, right: 0, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: r };
    case 'br':
      return { ...s.abs, bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: r };
    case 'bl':
      return { ...s.abs, bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: r };
  }
}

const s = StyleSheet.create({ abs: { position: 'absolute' } });
