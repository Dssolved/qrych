import * as Haptics from 'expo-haptics';
import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { usePalette } from '@/lib/theme';

import { Icon } from './Icon';

type Props<T> = {
  data: T[];
  keyOf: (item: T) => number;
  /** every row has the same height: the list computes drop positions from it */
  rowHeight: number;
  /** the row's content; `handle` is the drag grip to put where it belongs (usually on the right) */
  renderRow: (item: T, handle: ReactNode) => ReactNode;
  onReorder: (keys: number[]) => void;
  /** from useDragScrollLock, when the list is inside a scroll view */
  dragging?: SharedValue<boolean>;
};

/**
 * On iOS the scroll view pans along with a dragged row even though the row holds the responder,
 * so its scrolling is switched off for the drag. Through a shared value: a state change would
 * re-render the screen mid-gesture and recreate the row's responder.
 */
export function useDragScrollLock() {
  const dragging = useSharedValue(false);
  const scrollProps = useAnimatedProps(() => ({ scrollEnabled: !dragging.get() }));
  return { dragging, scrollProps };
}

/**
 * A short list reordered by dragging a grip. Built on PanResponder + Reanimated, no gesture library:
 * the dragged row follows the finger, the others slide out of its way, the new order is saved on drop.
 */
export function SortableList<T>({ data, keyOf, rowHeight, renderRow, onReorder, dragging }: Props<T>) {
  const from = useSharedValue(-1);
  const dy = useSharedValue(0);
  // the order shown right after a drop, until the saved order comes back from the database
  const [pending, setPending] = useState<number[] | null>(null);
  const dataKeys = data.map(keyOf).join();
  const [seenKeys, setSeenKeys] = useState(dataKeys);
  if (seenKeys !== dataKeys) {
    setSeenKeys(dataKeys);
    setPending(null);
  }

  const byKey = new Map(data.map((d) => [keyOf(d), d]));
  const rows = pending ? pending.map((k) => byKey.get(k)).filter((d): d is T => d !== undefined) : data;
  const order = rows.map(keyOf).join();

  // rows are in their new places now: drop the drag offsets in the same frame
  useLayoutEffect(() => {
    from.set(-1);
    dy.set(0);
  }, [order, from, dy]);

  const drop = (index: number, offset: number) => {
    const target = Math.max(0, Math.min(rows.length - 1, index + Math.round(offset / rowHeight)));
    if (target === index) {
      dy.set(withTiming(0, { duration: 150 }, () => from.set(-1)));
      return;
    }
    const keys = rows.map(keyOf);
    const [moved] = keys.splice(index, 1);
    keys.splice(target, 0, moved);
    setPending(keys);
    onReorder(keys);
  };

  return (
    <View>
      {rows.map((item, index) => (
        <Row
          key={keyOf(item)}
          index={index}
          count={rows.length}
          rowHeight={rowHeight}
          from={from}
          dy={dy}
          dragging={dragging}
          onDrop={drop}
          render={(handle) => renderRow(item, handle)}
        />
      ))}
    </View>
  );
}

function Row({
  index,
  count,
  rowHeight,
  from,
  dy,
  dragging,
  onDrop,
  render,
}: {
  index: number;
  count: number;
  rowHeight: number;
  from: SharedValue<number>;
  dy: SharedValue<number>;
  dragging?: SharedValue<boolean>;
  onDrop: (index: number, offset: number) => void;
  render: (handle: ReactNode) => ReactNode;
}) {
  const c = usePalette();
  // the parent doesn't re-render during a drag (everything moves through shared values),
  // so the responder isn't recreated mid-gesture
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // keep the gesture: the scroll view must not take it over while a row is dragged
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragging?.set(true);
          from.set(index);
          dy.set(0);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
        onPanResponderMove: (_, g) => dy.set(g.dy),
        onPanResponderRelease: (_, g) => {
          dragging?.set(false);
          onDrop(index, g.dy);
        },
        onPanResponderTerminate: (_, g) => {
          dragging?.set(false);
          onDrop(index, g.dy);
        },
      }),
    [index, onDrop, from, dy, dragging],
  );

  const style = useAnimatedStyle(() => {
    const f = from.get();
    if (f < 0) return { transform: [{ translateY: 0 }, { scale: 1 }], zIndex: 0, elevation: 0 };
    if (f === index) return { transform: [{ translateY: dy.get() }, { scale: 1.02 }], zIndex: 10, elevation: 6 };
    const target = Math.max(0, Math.min(count - 1, f + Math.round(dy.get() / rowHeight)));
    let shift = 0;
    if (f < target && index > f && index <= target) shift = -rowHeight;
    if (f > target && index >= target && index < f) shift = rowHeight;
    return { transform: [{ translateY: withTiming(shift, { duration: 150 }) }, { scale: 1 }], zIndex: 0, elevation: 0 };
  });

  const handle = (
    <View {...responder.panHandlers} hitSlop={8} style={{ paddingHorizontal: 8, height: rowHeight, justifyContent: 'center' }}>
      <Icon name="drag" size={22} color={c.faint} />
    </View>
  );

  return <Animated.View style={[{ height: rowHeight, backgroundColor: c.surface }, style]}>{render(handle)}</Animated.View>;
}
