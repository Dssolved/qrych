import { type ComponentProps, forwardRef } from 'react';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';

type AnimatedScrollProps = ComponentProps<typeof Animated.ScrollView>;
type LockProps = AnimatedScrollProps['animatedProps'];

// the keyboard handling drives the scroll view with animated props of its own: a drag lock goes beside them
const LockableScrollView = forwardRef<Animated.ScrollView, AnimatedScrollProps & { lockProps?: LockProps }>(
  ({ lockProps, animatedProps, ...props }, ref) => (
    <Animated.ScrollView ref={ref} {...props} animatedProps={[animatedProps, lockProps].filter(Boolean) as LockProps} />
  ),
);
LockableScrollView.displayName = 'LockableScrollView';

/**
 * A scroll view whose focused field stays above the keyboard, on both platforms (with edge-to-edge Android the
 * window does not shrink for the keyboard by itself). `lockProps` — from `useDragScrollLock`, when the screen has a
 * list reordered by dragging.
 */
export function KeyboardScrollView({ lockProps, ...props }: ComponentProps<typeof KeyboardAwareScrollView> & { lockProps?: LockProps }) {
  if (!lockProps) return <KeyboardAwareScrollView bottomOffset={24} {...props} />;
  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      {...props}
      // passed on untouched to the scroll view inside
      {...({ lockProps } as object)}
      ScrollViewComponent={LockableScrollView as never}
    />
  );
}
