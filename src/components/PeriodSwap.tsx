import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { FADE_IN, FADE_OUT, FADE_SHIFT, PAGE_DURATION } from '@/lib/motion';
import type { MonthAnimVariant } from '@/lib/settings';

type Dir = -1 | 0 | 1;
type Layer = { key: string; dir: Dir; shown: boolean };
type Anim = { opacity: SharedValue<number>; x: SharedValue<number> };

const easeOut = Easing.out(Easing.cubic);

/**
 * Switches between periods (months) without an empty frame and without the two overlapping.
 * The period on screen stays; the new one mounts on top, invisible, and lays out. Only when it is
 * really on screen (first layout + two frames) does the switch start, all on the UI thread and
 * started in one go (the old layer's animation too, through its shared values), so no JS or
 * mounting runs during it:
 * - fade: the old one fades out (90 ms), then the new one fades in from a 14-dp shift (150 ms);
 *   at any moment only one of them is visibly there.
 * - page: the old one slides out by the full width, the new one slides in from the other side
 *   (240 ms), no fade; the container clips them, so they never overlap.
 * At most two layers: a period requested while one is still coming replaces it (it was never
 * seen); one requested mid-switch makes the arriving layer the base and drops the leaving one.
 *
 * render(key) draws a period by its key, so each layer reads its own data (keep it memoized:
 * layers re-render when the switch state changes). onShown(key): the switch starts (e.g. switch
 * the title with it); onEntered(key): it is over (e.g. render the rest of the list).
 */
export function PeriodSwap({
  periodKey,
  dir,
  mode,
  render,
  style,
  layerStyle,
  onShown,
  onEntered,
}: {
  periodKey: string;
  dir: Dir;
  mode: MonthAnimVariant;
  render: (key: string) => ReactNode;
  style?: StyleProp<ViewStyle>;
  layerStyle?: StyleProp<ViewStyle>;
  onShown?: (key: string) => void;
  onEntered?: (key: string) => void;
}) {
  const [layers, setLayers] = useState<Layer[]>([{ key: periodKey, dir: 0, shown: true }]);
  // layers' animated values by key, and the container's width (how far a page slides)
  const anims = useRef(new Map<string, Anim>());
  const width = useRef(0);

  // a new period: adjust the layers right in render (React's pattern for state that follows a prop)
  const top = layers[layers.length - 1];
  if (top.key !== periodKey) {
    // what is on screen now: the coming layer if it already shows, else the base
    const base = top.shown ? top : layers[0];
    setLayers(base.key === periodKey ? [base] : [base, { key: periodKey, dir, shown: false }]);
  }

  /** The coming layer is on screen (invisible): run the switch. Returns its duration. */
  const begin = (key: string, layerDir: Dir): number => {
    const coming = anims.current.get(key);
    const base = [...anims.current.entries()].find(([k]) => k !== key)?.[1];
    if (!coming) return 0;
    let total: number;
    if (mode === 'page' && layerDir !== 0) {
      const w = width.current || 400;
      base?.x.set(withTiming(-layerDir * w, { duration: PAGE_DURATION, easing: easeOut }));
      coming.x.set(layerDir * w);
      coming.opacity.set(1);
      coming.x.set(withTiming(0, { duration: PAGE_DURATION, easing: easeOut }));
      total = PAGE_DURATION;
    } else {
      base?.opacity.set(withTiming(0, { duration: FADE_OUT }));
      coming.x.set(layerDir * FADE_SHIFT);
      coming.opacity.set(withDelay(FADE_OUT, withTiming(1, { duration: FADE_IN, easing: easeOut })));
      coming.x.set(withDelay(FADE_OUT, withTiming(0, { duration: FADE_IN, easing: easeOut })));
      total = FADE_OUT + FADE_IN;
    }
    setLayers((ls) => ls.map((l) => (l.key === key ? { ...l, shown: true } : l)));
    onShown?.(key);
    return total;
  };
  const done = (key: string) => {
    setLayers((ls) => {
      const i = ls.findIndex((l) => l.key === key);
      return i > 0 ? ls.slice(i) : ls;
    });
    onEntered?.(key);
  };

  return (
    <View
      style={[style, mode === 'page' && styles.clip]}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
      }}>
      {layers.map((l, i) => {
        const newest = i === layers.length - 1;
        return (
          <SwapLayer
            key={l.key}
            layer={l}
            anims={anims}
            style={[layerStyle, !newest && StyleSheet.absoluteFill]}
            pointerEvents={newest ? 'auto' : 'none'}
            begin={begin}
            onDone={done}>
            {render(l.key)}
          </SwapLayer>
        );
      })}
    </View>
  );
}

function SwapLayer({
  layer,
  anims,
  style,
  pointerEvents,
  begin,
  onDone,
  children,
}: {
  layer: Layer;
  anims: RefObject<Map<string, Anim>>;
  style: StyleProp<ViewStyle>;
  pointerEvents: 'auto' | 'none';
  begin: (key: string, dir: Dir) => number;
  onDone: (key: string) => void;
  children: ReactNode;
}) {
  const opacity = useSharedValue(layer.shown ? 1 : 0);
  const x = useSharedValue(0);
  const laidOut = useRef(false);
  const pending = useRef<{ frame?: number; timer?: ReturnType<typeof setTimeout> }>({});
  const { key } = layer;

  useEffect(() => {
    const map = anims.current;
    map.set(key, { opacity, x });
    const p = pending.current;
    return () => {
      map.delete(key);
      if (p.frame != null) cancelAnimationFrame(p.frame);
      if (p.timer != null) clearTimeout(p.timer);
    };
  }, [anims, key, opacity, x]);

  // waits until the layer is really on screen: its first layout, then two more frames
  const onLayout = () => {
    if (laidOut.current) return;
    laidOut.current = true;
    pending.current.frame = requestAnimationFrame(() => {
      pending.current.frame = requestAnimationFrame(() => {
        // the first period has nothing to switch from
        const duration = layer.shown ? 0 : begin(key, layer.dir);
        pending.current.timer = setTimeout(() => onDone(key), duration);
      });
    });
  };

  const anim = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }] }));
  return (
    <Animated.View style={[style, anim]} pointerEvents={pointerEvents} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
