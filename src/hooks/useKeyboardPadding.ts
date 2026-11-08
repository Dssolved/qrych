import { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** For a bottom sheet: what it holds stays above the keyboard, the sheet itself does not move. */
export function useKeyboardPadding(extra = 12) {
  const bottom = useSafeAreaInsets().bottom;
  const keyboard = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  return useAnimatedStyle(() => ({ paddingBottom: Math.max(bottom, keyboard.height.get()) + extra }));
}
