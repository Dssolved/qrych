import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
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

/** How far above the island the screen starts to fade into the background. */
const FADE_ABOVE = 32;

/**
 * The tab bar as a floating island (Android, wave 13; Артём's example — Telegram): a rounded capsule above the
 * bottom edge, icons with labels, the picked tab on a soft pill. The screens scroll under it, and the bottom of the
 * screen fades into the background behind it so the list goes away softly. «Счета» shows once there is an account.
 */
export function IslandTabBar({ state, emitter, navigateToTab, insets, walletTab }: BottomTabBarProps & { walletTab: boolean }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const fade = islandSpace(insets.bottom) + FADE_ABOVE;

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
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab || (route.name === 'wallet' && !walletTab)) return null;
          const focused = index === state.index;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Tap
              key={route.key}
              onPress={onPress}
              scaleTo={0.94}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={t(tab.label)}
              style={[s.item, focused && s.itemOn]}>
              <Icon name={tab.icon} size={24} color={focused ? c.text : c.muted} />
              <Text style={[s.label, focused && s.labelOn]} numberOfLines={1}>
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
    itemOn: { backgroundColor: c.surfaceAlt },
    label: { ...t.caption, fontWeight: '500', color: c.muted },
    labelOn: { color: c.text, fontWeight: '600' },
  }),
);
