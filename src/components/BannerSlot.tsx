import { type ReactNode, useEffect } from 'react';
import { AppState } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setBannerLift, useBannerFloor } from '@/lib/bannerSpace';

import { SwipeAway } from './SwipeAway';

/** Between the banner and what it stands on (the tab bar, the screen's bottom), and above it for the buttons it lifts. */
const GAP = 12;

/**
 * Where a banner shows: at the bottom, under the thumb — over the tab bar on a tab, over the safe area elsewhere
 * (Material's snackbar). Comes up from below, a swipe down sends it away, and it goes when the app is put away:
 * its timer stands still in the background, so it would still hang there on coming back (Артём, 2026-12-07).
 * Its height lifts the main screen's «+» and QR while it shows (bannerSpace).
 */
export function BannerSlot({ onAway, children }: { onAway: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const floor = useBannerFloor();

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'background' && onAway());
    return () => {
      sub.remove();
      setBannerLift(0);
    };
  }, [onAway]);

  return (
    <Animated.View
      entering={FadeInDown.duration(250)}
      exiting={FadeOutDown.duration(200)}
      onLayout={(e) => setBannerLift(e.nativeEvent.layout.height + GAP)}
      style={{ position: 'absolute', left: 16, right: 16, bottom: (floor ?? insets.bottom) + GAP }}>
      <SwipeAway down onAway={onAway}>
        {children}
      </SwipeAway>
    </Animated.View>
  );
}
