import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { PERIOD_DURATION, PERIOD_SHIFT } from '@/lib/motion';

type Dir = -1 | 0 | 1;
type Layer = { key: string; dir: Dir; shown: boolean };

/**
 * Switches between periods (months) without an empty frame. The period on screen stays until
 * the new one is really laid out (first layout + two frames); then the new one slides in from its
 * side with a fade while the old one fades and slides the other way, and the old one unmounts.
 * The new period is mounted on top, transparent, while it lays out; layers below the newest are
 * absolute, the newest is in the flow (it sizes the container).
 *
 * At most two layers: the one on screen and the one coming. A new period requested while one is
 * still coming replaces it (it was never seen); one requested mid-animation makes the arriving
 * layer the base and drops the leaving one.
 *
 * render(key) draws a period by its key, so each layer reads its own data (an old month stays
 * the old month while it leaves). onShown(key): the new period starts to show (e.g. switch the
 * title with it); onEntered(key): the animation is over (e.g. render the rest of the list).
 */
export function PeriodSwap({
  periodKey,
  dir,
  render,
  style,
  layerStyle,
  onShown,
  onEntered,
}: {
  periodKey: string;
  dir: Dir;
  render: (key: string) => ReactNode;
  style?: StyleProp<ViewStyle>;
  layerStyle?: StyleProp<ViewStyle>;
  onShown?: (key: string) => void;
  onEntered?: (key: string) => void;
}) {
  const [layers, setLayers] = useState<Layer[]>([{ key: periodKey, dir: 0, shown: true }]);

  // a new period: adjust the layers right in render (React's pattern for state that follows a prop)
  const top = layers[layers.length - 1];
  if (top.key !== periodKey) {
    // what is on screen now: the coming layer if it already shows, else the base
    const base = top.shown ? top : layers[0];
    setLayers(base.key === periodKey ? [base] : [base, { key: periodKey, dir, shown: false }]);
  }

  const start = (key: string) => {
    setLayers((ls) => ls.map((l) => (l.key === key ? { ...l, shown: true } : l)));
    onShown?.(key);
  };
  const done = (key: string) => {
    setLayers((ls) => {
      const i = ls.findIndex((l) => l.key === key);
      return i > 0 ? ls.slice(i) : ls;
    });
    onEntered?.(key);
  };

  const coming = layers.length > 1 ? layers[layers.length - 1] : null;
  return (
    <View style={style}>
      {layers.map((l, i) => {
        const newest = i === layers.length - 1;
        return (
          <SwapLayer
            key={l.key}
            layer={l}
            // the base leaves (the other way) once the coming one starts to show
            leaveDir={!newest && coming?.shown ? coming.dir : null}
            style={[layerStyle, !newest && StyleSheet.absoluteFill]}
            pointerEvents={newest ? 'auto' : 'none'}
            onStart={start}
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
  leaveDir,
  style,
  pointerEvents,
  onStart,
  onDone,
  children,
}: {
  layer: Layer;
  leaveDir: Dir | null;
  style: StyleProp<ViewStyle>;
  pointerEvents: 'auto' | 'none';
  onStart: (key: string) => void;
  onDone: (key: string) => void;
  children: ReactNode;
}) {
  // 1 = fully shown; offset: the side it slides from / to
  const progress = useSharedValue(layer.shown ? 1 : 0);
  const offset = useSharedValue(layer.dir * PERIOD_SHIFT);
  const laidOut = useRef(false);
  const pending = useRef<{ frame?: number; timer?: ReturnType<typeof setTimeout> }>({});
  const ease = { duration: PERIOD_DURATION, easing: Easing.out(Easing.cubic) };

  useEffect(() => {
    const p = pending.current;
    return () => {
      if (p.frame != null) cancelAnimationFrame(p.frame);
      if (p.timer != null) clearTimeout(p.timer);
    };
  }, []);

  useEffect(() => {
    if (leaveDir == null) return;
    offset.set(-leaveDir * PERIOD_SHIFT);
    progress.set(withTiming(0, { duration: PERIOD_DURATION, easing: Easing.out(Easing.cubic) }));
  }, [leaveDir, offset, progress]);

  // waits until the layer is really on screen: its first layout, then two more frames
  const onLayout = () => {
    if (laidOut.current) return;
    laidOut.current = true;
    pending.current.frame = requestAnimationFrame(() => {
      pending.current.frame = requestAnimationFrame(() => {
        if (layer.shown) {
          // the first period: nothing to animate
          onDone(layer.key);
          return;
        }
        progress.set(withTiming(1, ease));
        onStart(layer.key);
        pending.current.timer = setTimeout(() => onDone(layer.key), PERIOD_DURATION);
      });
    });
  };

  const anim = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateX: (1 - progress.get()) * offset.get() }],
  }));
  return (
    <Animated.View style={[style, anim]} pointerEvents={pointerEvents} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
}
