import { type ReactNode, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { makeStyles, usePalette } from '@/lib/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const draw = { duration: 650, easing: Easing.out(Easing.cubic) };

// ---------- donut ----------

export type DonutSegment = { key: string; value: number; color: string };

type DonutProps = {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  selectedKey?: string | null;
  onSelect?: (key: string | null) => void;
  /** what to show in the hole: total, selected category... */
  children?: ReactNode;
};

/** Ring chart; segments draw themselves clockwise when the data changes. */
export function DonutChart({ segments, size = 140, thickness = 14, selectedKey, onSelect, children }: DonutProps) {
  const c = usePalette();
  const r = (size - thickness - 6) / 2;
  const circumference = 2 * Math.PI * r;
  const total = segments.reduce((a, s) => a + s.value, 0);
  // a small gap between segments, unless one segment fills the ring
  const gap = segments.length > 1 ? Math.min(4, circumference / segments.length / 4) : 0;
  const dataKey = segments.map((s) => `${s.key}:${s.value}`).join('|');

  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(0);
    progress.set(withTiming(1, draw));
  }, [dataKey, progress]);

  let offset = 0;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceAlt} strokeWidth={thickness} fill="none" />
        {total > 0 &&
          segments.map((s) => {
            const len = (s.value / total) * circumference;
            const start = offset;
            offset += len;
            const dimmed = selectedKey != null && selectedKey !== s.key;
            return (
              <Segment
                key={s.key}
                cx={size / 2}
                r={r}
                color={s.color}
                thickness={selectedKey === s.key ? thickness + 5 : thickness}
                opacity={dimmed ? 0.3 : 1}
                length={Math.max(0, len - gap)}
                start={start}
                circumference={circumference}
                progress={progress}
                onPress={onSelect ? () => onSelect(selectedKey === s.key ? null : s.key) : undefined}
              />
            );
          })}
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

function Segment({
  cx,
  r,
  color,
  thickness,
  opacity,
  length,
  start,
  circumference,
  progress,
  onPress,
}: {
  cx: number;
  r: number;
  color: string;
  thickness: number;
  opacity: number;
  length: number;
  start: number;
  circumference: number;
  progress: SharedValue<number>;
  onPress?: () => void;
}) {
  // the whole ring sweeps from 12 o'clock: each segment appears once the sweep reaches it
  const props = useAnimatedProps(() => {
    const swept = progress.get() * circumference;
    const visible = Math.max(0, Math.min(length, swept - start));
    return { strokeDasharray: [visible, circumference] };
  });
  return (
    <AnimatedCircle
      cx={cx}
      cy={cx}
      r={r}
      stroke={color}
      strokeWidth={thickness}
      strokeOpacity={opacity}
      fill="none"
      strokeDashoffset={-start}
      rotation={-90}
      origin={`${cx}, ${cx}`}
      animatedProps={props}
      onPress={onPress}
    />
  );
}

// ---------- bars ----------

export type Bar = { key: string; label: string; value: number };

type BarProps = {
  bars: Bar[];
  height?: number;
  color: string;
  /** highlighted bar, e.g. the current month */
  activeKey?: string;
  onPress?: (key: string) => void;
  /** shows the active bar's value above it */
  formatValue?: (value: number) => string;
};

/** Vertical bars that grow in; the active one is colored, the rest neutral. */
export function BarChart({ bars, height = 110, color, activeKey, onPress, formatValue }: BarProps) {
  const s = useStyles();
  const c = usePalette();
  const max = Math.max(1, ...bars.map((b) => b.value));
  const active = bars.find((b) => b.key === activeKey);
  return (
    <View>
      {formatValue && (
        <Text style={[s.value, { color: active ? c.text : c.muted }]} numberOfLines={1}>
          {active ? `${active.label} · ${formatValue(active.value)}` : ' '}
        </Text>
      )}
      <View style={[s.bars, { height }]}>
        {bars.map((b) => (
          <Pressable key={b.key} style={s.barSlot} onPress={onPress ? () => onPress(b.key) : undefined}>
            <GrowingBar ratio={b.value / max} height={height} color={b.key === activeKey ? color : c.pressed} />
          </Pressable>
        ))}
      </View>
      <View style={s.labels}>
        {bars.map((b) => (
          <Text key={b.key} style={[s.label, b.key === activeKey && { color: c.text }]} numberOfLines={1}>
            {b.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

function GrowingBar({ ratio, height, color }: { ratio: number; height: number; color: string }) {
  const h = useSharedValue(0);
  useEffect(() => {
    // empty months keep a hairline so the axis reads as continuous
    h.set(withTiming(Math.max(3, ratio * height), draw));
  }, [ratio, height, h]);
  const style = useAnimatedStyle(() => ({ height: h.get() }));
  return <Animated.View style={[{ width: '100%', borderRadius: 6, backgroundColor: color }, style]} />;
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
    barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    labels: { flexDirection: 'row', gap: 6, marginTop: 6 },
    label: { ...t.caption, flex: 1, textAlign: 'center', color: c.muted },
    value: { ...t.subhead, fontWeight: '600', marginBottom: 10, fontVariant: ['tabular-nums'] },
  }),
);
