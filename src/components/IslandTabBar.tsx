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

/** One tab: «Статистика» fits, and the island keeps the size it had with Russian labels. */
const TAB_WIDTH = 86;

/** Inside the island, between its wall and the tabs. */
const ISLAND_PADDING = 6;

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
  // the island's inner walls, from the island's own size (its padding inside): the tabs' spots went stale when the
  // language changed the island's width, and the pill flew past the wall in English (Артём, 2026-12-07)
  const wallLeft = useSharedValue(0);
  const wallRight = useSharedValue(0);
  useEffect(() => {
    const spot = litKey ? spots[litKey] : undefined;
    if (!spot) return;
    // the first time in place, after that sliding; to the first or the last tab without the bounce — it would hit the wall
    const shown = state.routes.map((r) => spots[r.key]).filter((o): o is { x: number; width: number } => o != null);
    const atEnd = spot.x <= Math.min(...shown.map((o) => o.x)) || spot.x + spot.width >= Math.max(...shown.map((o) => o.x + o.width));
    const spring = atEnd ? { ...PILL_SPRING, overshootClamping: true } : PILL_SPRING;
    if (pillX.get() < 0) {
      pillX.set(spot.x);
      pillW.set(spot.width);
    } else {
      pillX.set(withSpring(spot.x, spring));
      pillW.set(withSpring(spot.width, spring));
    }
  }, [litKey, spots, state.routes, pillX, pillW]);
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
      <View
        style={[s.island, { marginTop: FADE_ABOVE, marginBottom: insets.bottom + 8 }]}
        onLayout={(e) => {
          wallLeft.set(ISLAND_PADDING);
          wallRight.set(e.nativeEvent.layout.width - ISLAND_PADDING);
        }}>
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
      paddingHorizontal: ISLAND_PADDING,
      borderRadius: ISLAND_HEIGHT / 2,
      // a touch lighter than the screen and almost opaque: the list under it shows only as a hint
      backgroundColor: `${c.surface}F2`,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      elevation: 10,
    },
    // every tab one width, as wide as the longest Russian label needs: the island sized itself by its labels, and a
    // label turning bold on the touch moved it under the sliding pill (it flew past the wall in English, 2026-12-07)
    item: { width: TAB_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2, height: ISLAND_HEIGHT - 12, paddingHorizontal: 4, borderRadius: (ISLAND_HEIGHT - 12) / 2 },
    pill: { position: 'absolute', left: 0, top: 6, height: ISLAND_HEIGHT - 12, borderRadius: (ISLAND_HEIGHT - 12) / 2, backgroundColor: c.surfaceAlt },
    label: { ...t.caption, fontWeight: '500', color: c.muted },
    labelOn: { color: c.text, fontWeight: '600' },
  }),
);
