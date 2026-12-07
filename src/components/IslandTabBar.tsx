import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { ISLAND_HEIGHT, islandSpace } from '@/lib/bannerSpace';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';

const TABS: Record<string, { icon: IconName; label: 'tabs.transactions' | 'tabs.stats' | 'tabs.accounts' | 'tabs.settings' }> = {
  index: { icon: 'operations', label: 'tabs.transactions' },
  stats: { icon: 'portion', label: 'tabs.stats' },
  wallet: { icon: 'wallet', label: 'tabs.accounts' },
  settings: { icon: 'settings', label: 'tabs.settings' },
};

/** The pill under the picked tab slides to the next one: quick, with a small overshoot (Артём: «живее»). */
const PILL_SPRING = { damping: 18, stiffness: 420, mass: 0.6 };

/** How far above the island the screen starts to fade into the background. */
const FADE_ABOVE = 32;

/**
 * The tab bar as a floating island (Android, wave 13; Артём's example — Telegram): a rounded capsule above the
 * bottom edge, icons with labels, the picked tab on a soft pill. The screens scroll under it, and the bottom of the
 * screen fades into the background behind it so the list goes away softly. «Счета» shows once there is an account.
 * The pill moves on the touch itself, before the screen changes, and slides over: the press feels immediate.
 */
export function IslandTabBar({ state, emitter, navigateToTab, insets, walletTab }: BottomTabBarProps & { walletTab: boolean }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const fade = islandSpace(insets.bottom) + FADE_ABOVE;
  // where each tab sits in the island, for the sliding pill
  const [spots, setSpots] = useState<Record<string, { x: number; width: number }>>({});
  // the tab just touched: lit at once, while the navigator is still switching (dropped once the index moves)
  const [touched, setTouched] = useState<{ key: string; from: number } | null>(null);
  const focusedKey = state.routes[state.index]?.key;
  const litKey = touched && touched.from === state.index ? touched.key : focusedKey;
  const pillX = useSharedValue(-1);
  const pillW = useSharedValue(0);
  // the island's inner walls: the first tab's left edge and the last one's right edge
  const wallLeft = useSharedValue(0);
  const wallRight = useSharedValue(0);
  useEffect(() => {
    const spot = litKey ? spots[litKey] : undefined;
    if (!spot) return;
    const all = Object.values(spots);
    wallLeft.set(Math.min(...all.map((o) => o.x)));
    wallRight.set(Math.max(...all.map((o) => o.x + o.width)));
    // the first time in place, after that sliding
    if (pillX.get() < 0) {
      pillX.set(spot.x);
      pillW.set(spot.width);
    } else {
      pillX.set(withSpring(spot.x, PILL_SPRING));
      pillW.set(withSpring(spot.width, PILL_SPRING));
    }
  }, [litKey, spots, pillX, pillW, wallLeft, wallRight]);
  // the spring may overshoot between tabs, but never through the island's wall: at the ends the pill stops against it
  const pill = useAnimatedStyle(() => {
    const room = wallRight.get() - wallLeft.get();
    const w = room > 0 ? Math.min(pillW.get(), room) : pillW.get();
    const x = room > 0 ? Math.min(Math.max(pillX.get(), wallLeft.get()), wallRight.get() - w) : pillX.get();
    return { opacity: pillX.get() < 0 ? 0 : 1, transform: [{ translateX: x }], width: w };
  });

  return (
    <View pointerEvents="box-none" style={s.wrap}>
      <Svg pointerEvents="none" width="100%" height={fade} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="islandFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.bg} stopOpacity={0} />
            <Stop offset="0.55" stopColor={c.bg} stopOpacity={0.75} />
            <Stop offset="1" stopColor={c.bg} stopOpacity={0.95} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={fade} fill="url(#islandFade)" />
      </Svg>
      <View style={[s.island, { marginTop: FADE_ABOVE, marginBottom: insets.bottom + 8 }]}>
        <Animated.View pointerEvents="none" style={[s.pill, pill]} />
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab || (route.name === 'wallet' && !walletTab)) return null;
          const focused = index === state.index;
          const lit = route.key === litKey;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Tap
              key={route.key}
              onPressIn={() => setTouched({ key: route.key, from: state.index })}
              onPress={onPress}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                setSpots((o) => (o[route.key]?.x === x && o[route.key]?.width === width ? o : { ...o, [route.key]: { x, width } }));
              }}
              scaleTo={0.9}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={t(tab.label)}
              style={s.item}>
              <Icon name={tab.icon} size={24} color={lit ? c.text : c.muted} />
              <Text style={[s.label, lit && s.labelOn]} numberOfLines={1}>
                {t(tab.label)}
              </Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
    island: {
      flexDirection: 'row',
      alignItems: 'center',
      height: ISLAND_HEIGHT,
      paddingHorizontal: 6,
      borderRadius: ISLAND_HEIGHT / 2,
      // a touch lighter than the screen and almost opaque: the list under it shows only as a hint
      backgroundColor: `${c.surface}F2`,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      elevation: 10,
    },
    item: { alignItems: 'center', justifyContent: 'center', gap: 2, height: ISLAND_HEIGHT - 12, minWidth: 78, paddingHorizontal: 12, borderRadius: (ISLAND_HEIGHT - 12) / 2 },
    pill: { position: 'absolute', left: 0, top: 6, height: ISLAND_HEIGHT - 12, borderRadius: (ISLAND_HEIGHT - 12) / 2, backgroundColor: c.surfaceAlt },
    label: { ...t.caption, fontWeight: '500', color: c.muted },
    labelOn: { color: c.text, fontWeight: '600' },
  }),
);
