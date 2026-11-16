import { type ReactNode, useEffect, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { sliceAt } from '@/lib/donut';
import { groupLabel } from '@/lib/stats';
import { makeStyles, usePalette } from '@/lib/theme';

import { Tap } from './Tap';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const draw = { duration: 650, easing: Easing.out(Easing.cubic) };

// ---------- donut ----------

export type DonutSegment = {
  key: string;
  value: number;
  color: string;
  /** lighter shades of one color (subcategories of a section) */
  opacity?: number;
};

type DonutProps = {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  selectedKey?: string | null;
  onPress?: (key: string) => void;
  onLongPress?: (key: string) => void;
  /** a tap on the hole: back from subcategories, clear the selection */
  onCenterPress?: () => void;
  /** what to show in the hole: total, selected category... */
  children?: ReactNode;
};

/** Ring chart; segments draw themselves clockwise when the data changes. */
/** The share of the hole a tap on the center answers to. */
const CENTER_TAP = 0.7;

export function DonutChart({ segments, size = 140, thickness = 14, selectedKey, onPress, onLongPress, onCenterPress, children }: DonutProps) {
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

  // the slice is found from where the finger landed: see lib/donut.ts
  const keyAt = (e: GestureResponderEvent) => {
    const i = sliceAt(e.nativeEvent.locationX, e.nativeEvent.locationY, size, r, thickness, segments.map((s) => s.value));
    return i == null ? null : segments[i].key;
  };
  const press = (handler: ((key: string) => void) | undefined) =>
    handler
      ? (e: GestureResponderEvent) => {
          const key = keyAt(e);
          if (key != null) handler(key);
        }
      : undefined;

  let offset = 0;
  const hole = size - 2 * (thickness + 8);
  return (
    <View style={{ width: size, height: size }}>
      <Tap scaleTo={1} onPress={press(onPress)} onLongPress={press(onLongPress)} delayLongPress={350} disabled={!onPress && !onLongPress} style={StyleSheet.absoluteFill}>
      <Svg width={size} height={size} pointerEvents="none">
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
                opacity={(s.opacity ?? 1) * (dimmed ? 0.3 : 1)}
                length={Math.max(0, len - gap)}
                start={start}
                circumference={circumference}
                progress={progress}
              />
            );
          })}
      </Svg>
      </Tap>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
        <View style={{ width: hole, alignItems: 'center' }}>{children}</View>
      </View>
      {onCenterPress && (
        // the inner part of the hole only: a tap near the ring is the ring's (it picks a slice)
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="box-none">
          <Tap onPress={onCenterPress} scaleTo={1} style={{ width: hole * CENTER_TAP, height: hole * CENTER_TAP, borderRadius: hole / 2 }} />
        </View>
      )}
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
    />
  );
}

// ---------- bars ----------

export type Bar = {
  key: string;
  /** under the bar; long charts leave it out and label the groups */
  label?: string;
  value: number;
  /** full color: the selected period; the rest take a muted shade of the same color */
  strong?: boolean;
  /** the period still going (the current month): a pale bar with a dashed edge — it will grow */
  unfinished?: boolean;
  /** bars of a group (a year) sit together, a small gap between groups, the group's name under them */
  group?: string;
  /** a month still ahead: no bar, only a muted label */
  future?: boolean;
};

type BarProps = {
  bars: Bar[];
  height?: number;
  color: string;
  /** dashed line of the average with a small "avg" mark */
  average?: number | null;
  averageLabel?: string;
  onPress?: (key: string) => void;
};

/** Muted bars: the same color, lighter (one style for months and years). */
const MUTED = 0.32;
/** the fill of a bar still growing (the current month), under its dashed edge */
const UNFINISHED = 0.3;

/** Vertical bars that grow in, grouped by year when the bars say so. */
export function BarChart({ bars, height = 110, color, average, averageLabel, onPress }: BarProps) {
  const s = useStyles();
  const c = usePalette();
  const max = Math.max(1, ...bars.map((b) => b.value), average ?? 0);
  const groups: { name: string; bars: Bar[] }[] = [];
  for (const b of bars) {
    const name = b.group ?? '';
    if (groups.at(-1)?.name !== name) groups.push({ name, bars: [] });
    groups.at(-1)!.bars.push(b);
  }
  const named = groups.some((g) => g.name);
  const dense = bars.length > 14;
  const gap = dense ? 2 : 4;
  return (
    <View>
      <View style={[s.groups, { height }]}>
        {groups.map((g) => (
          <View key={g.name} style={[s.group, { flex: g.bars.length, gap }]}>
            {g.bars.map((b) => (
              <Tap key={b.key} scaleTo={0.92} disabled={!onPress} style={s.barSlot} onPress={() => onPress?.(b.key)}>
                {!b.future && (
                  <GrowingBar ratio={b.value / max} height={height} color={color} opacity={b.unfinished ? UNFINISHED : b.strong ? 1 : MUTED} radius={dense ? 3 : 6} />
                )}
                {b.unfinished && b.value > 0 && (
                  <View style={[s.unfinished, { height: (b.value / max) * height, borderColor: color, borderRadius: dense ? 3 : 6 }]} />
                )}
              </Tap>
            ))}
          </View>
        ))}
        {average != null && average > 0 && (
          <View pointerEvents="none" style={[s.average, { bottom: (average / max) * height - 1 }]}>
            <Svg width="100%" height={2}>
              <Line x1="0" y1="1" x2="100%" y2="1" stroke={c.muted} strokeWidth={1.2} strokeDasharray="4 4" />
            </Svg>
            {averageLabel && <Text style={s.averageLabel}>{averageLabel}</Text>}
          </View>
        )}
      </View>
      {bars.some((b) => b.label) && (
        <View style={s.groups}>
          {groups.map((g) => (
            <View key={g.name} style={[s.group, { flex: g.bars.length, gap }]}>
              {g.bars.map((b) => (
                <Text key={b.key} style={[s.label, b.strong && !b.future && { color: c.text }, b.future && { color: c.faint }]} numberOfLines={1}>
                  {b.label}
                </Text>
              ))}
            </View>
          ))}
        </View>
      )}
      {named && (
        <View style={s.groups}>
          {groups.map((g) => (
            <Text key={g.name} style={[s.groupLabel, { flex: g.bars.length }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {groupLabel(g.name, g.bars.length, bars.length)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function GrowingBar({ ratio, height, color, opacity, radius }: { ratio: number; height: number; color: string; opacity: number; radius: number }) {
  const h = useSharedValue(0);
  useEffect(() => {
    // empty months keep a hairline so the axis reads as continuous
    h.set(withTiming(Math.max(3, ratio * height), draw));
  }, [ratio, height, h]);
  const style = useAnimatedStyle(() => ({ height: h.get() }));
  return <Animated.View style={[{ width: '100%', borderRadius: radius, backgroundColor: color, opacity }, style]} />;
}

// ---------- price line ----------

/**
 * A price over purchases (ROADMAP wave 6, step 4): a line through a dot for each, evenly spaced, the axis from the
 * lowest to the highest so a change of a few percent shows; the latest dot full, the rest hollow. Bars would grow
 * from zero and make 500 and 550 look the same.
 */
export function PriceLine({ values, height = 90, color }: { values: number[]; height?: number; color: string }) {
  const c = usePalette();
  const [width, setWidth] = useState(0);
  const pad = 6;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (values.length === 1 ? width / 2 : pad + (i * (width - 2 * pad)) / (values.length - 1));
  // one price throughout: a flat line in the middle
  const y = (v: number) => (max === min ? height / 2 : pad + (1 - (v - min) / span) * (height - 2 * pad));
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={height}>
          <Polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {values.map((v, i) => {
            const last = i === values.length - 1;
            return <Circle key={i} cx={x(i)} cy={y(v)} r={last ? 5 : 3.5} fill={last ? color : c.surface} stroke={color} strokeWidth={2} />;
          })}
        </Svg>
      )}
    </View>
  );
}

/** A horizontal bar of parts (fixed | everyday), each with its own color. */
export function SplitBar({ parts, height = 8 }: { parts: { key: string; value: number; color: string }[]; height?: number }) {
  const c = usePalette();
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: c.surfaceAlt, gap: total > 0 ? 2 : 0 }}>
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => <View key={p.key} style={{ flex: p.value / total, backgroundColor: p.color }} />)}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    groups: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    group: { flexDirection: 'row', alignItems: 'flex-end', height: '100%' },
    barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
    unfinished: { position: 'absolute', left: 0, right: 0, bottom: 0, borderWidth: 1.5, borderStyle: 'dashed' },
    average: { position: 'absolute', left: 0, right: 0, height: 2 },
    averageLabel: { ...t.caption, color: c.muted, position: 'absolute', right: 0, bottom: 3, backgroundColor: c.surface, paddingHorizontal: 3, borderRadius: 4 },
    label: { ...t.caption, flex: 1, textAlign: 'center', color: c.muted, marginTop: 6 },
    groupLabel: { ...t.caption, textAlign: 'center', color: c.muted, marginTop: 4 },
  }),
);
