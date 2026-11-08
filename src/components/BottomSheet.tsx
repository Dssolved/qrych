// One bottom sheet for the whole app (category, type, questions, calendar, period, groups, icons): the backdrop
// fades in place while the sheet slides up, both leave the same way, the sheet can be swiped down by its top
// (the handle and the title), and everything inside sits on one left edge, SHEET_EDGE.
// See DECISIONS «Окна снизу: один компонент».
import { type ComponentProps, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Modal, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '@/lib/theme';

/** The left and right edge of everything in a sheet. */
export const SHEET_EDGE = 16;
/** How long the sheet takes to leave. */
export const SHEET_OUT_MS = 220;
const IN_MS = 260;
/** A pull further than this, or a quick flick, closes the sheet. */
const CLOSE_DISTANCE = 80;
const CLOSE_VELOCITY = 0.8;
/** A pull that starts this far from the sheet's top edge takes the sheet: the handle, the title and some room. */
const TOP_ZONE = 72;
const BACK = { damping: 20, stiffness: 220 };

type Props = {
  visible: boolean;
  onClose: () => void;
  /** pinned at the top under the handle: a drag on it pulls the sheet down too */
  title?: ReactNode;
  children: ReactNode;
  /** the sheet itself: a height limit, a keyboard padding (an animated style is fine) */
  style?: ComponentProps<typeof Animated.View>['style'];
  /** no bottom inset: the content pads itself (a list that scrolls under the navigation bar) */
  noInset?: boolean;
};

export function BottomSheet({ visible, onClose, title, children, style, noInset }: Props) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  // still on screen while it leaves; what it showed stays the same during that (the parent may have moved on)
  const [mounted, setMounted] = useState(visible);
  const [shown, setShown] = useState({ title, children });
  if (visible && !mounted) setMounted(true);
  if (visible && (shown.title !== title || shown.children !== children)) setShown({ title, children });

  const height = useSharedValue(800);
  const top = useSharedValue(0); // the sheet's top edge on screen, where it rests
  const offset = useSharedValue(800); // how far below its place the sheet is
  const fade = useSharedValue(0);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      offset.set(withTiming(0, { duration: IN_MS, easing: Easing.out(Easing.cubic) }));
      fade.set(withTiming(1, { duration: IN_MS }));
    } else {
      fade.set(withTiming(0, { duration: SHEET_OUT_MS }));
      offset.set(
        withTiming(height.get(), { duration: SHEET_OUT_MS, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, mounted, offset, fade, height]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // capture: a pull in the top strip is the sheet's even over a button or a list; a tap there stays the button's
        onMoveShouldSetPanResponderCapture: (_, g) => g.y0 - top.get() < TOP_ZONE && g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => offset.set(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) onClose();
          else offset.set(withSpring(0, BACK));
        },
        onPanResponderTerminate: () => offset.set(withSpring(0, BACK)),
      }),
    [offset, top, onClose],
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" />
      </Animated.View>
      <View style={s.place} pointerEvents="box-none">
        <Animated.View
          {...pan.panHandlers}
          style={[s.sheet, !noInset && { paddingBottom: insets.bottom + 12 }, style, sheetStyle]}
          onLayout={(e) => {
            height.set(e.nativeEvent.layout.height + 40);
            top.set(e.nativeEvent.layout.y);
          }}>
          <View style={s.top}>
            <View style={s.handle} />
            {shown.title}
          </View>
          {shown.children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    backdrop: { backgroundColor: c.overlay },
    place: { flex: 1, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: c.bg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: SHEET_EDGE,
    },
    top: { paddingBottom: 4 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
  }),
);
