import { useFocusEffect } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettings } from './settings';

// The banners («Отменить», «Чек загрузился») sit at the bottom, under the thumb (wave 13, like Material's snackbar).
// They live in the root layout, above every screen, so they need to know two things:
//   floor — how far from the window's bottom the screen's own content ends: on a tab, the tab bar's top;
//           null on other screens (the safe area is enough there);
//   lift  — how tall the banner on screen is: the main screen's «+» and QR go up by it while it shows.

/** On iPhone the tab bar floats over the screen: its height is not measured but known. */
export const TAB_BAR_IOS = 76;

/** The island tab bar (Android, wave 13): its height and its gap above the system bar. */
export const ISLAND_HEIGHT = 64;
const ISLAND_GAP = 8;
/** From the window's bottom to the island's top: the screens scroll under it and keep this much room at the end. */
export const islandSpace = (bottomInset: number) => bottomInset + ISLAND_GAP + ISLAND_HEIGHT;

/** The island is on: Android, and QRych Dev did not switch back to the system bar. */
export const useIsland = () => {
  const { devTabBar } = useSettings();
  return Platform.OS === 'android' && devTabBar === 'island';
};

/** Room a tab's scrolling content keeps at its end so its last line comes out from under the island; 0 without it. */
export function useTabBottomSpace(): number {
  const island = useIsland();
  const insets = useSafeAreaInsets();
  return island ? islandSpace(insets.bottom) + 8 : 0;
}

let floor: number | null = null;
let lift = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

let rootHeight = 0;
/** The root layout's height (the window the banners are placed in). */
export const setRootHeight = (h: number) => {
  rootHeight = h;
};

const setFloor = (v: number | null) => {
  if (v === floor) return;
  floor = v;
  emit();
};

/** The banner on screen reports its height; 0 when it goes. */
export const setBannerLift = (h: number) => {
  if (h === lift) return;
  lift = h;
  emit();
};

export const useBannerFloor = () => useSyncExternalStore(subscribe, () => floor);
export const useBannerLift = () => useSyncExternalStore(subscribe, () => lift);

/**
 * For a tab's root view: while the tab is in front, the banners stand on its bottom edge (the tab bar's top).
 * Returns the ref and the onLayout for that view.
 */
export function useTabBannerFloor() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const island = useIsland();
  const { bottom } = useSafeAreaInsets();
  const measure = useCallback(() => {
    if (Platform.OS === 'ios') return setFloor(TAB_BAR_IOS);
    // the island floats over the screen, as the iPhone's bar: its top is known
    if (island) return setFloor(islandSpace(bottom));
    ref.current?.measureInWindow((_x, y, _w, h) => {
      if (rootHeight > 0 && h > 0) setFloor(Math.max(0, rootHeight - (y + h)));
    });
  }, [island, bottom]);
  useFocusEffect(
    useCallback(() => {
      measure();
      return () => setFloor(null);
    }, [measure]),
  );
  return [ref, measure] as const;
}
