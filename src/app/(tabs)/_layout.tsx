import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import { IslandTabBar } from '@/components/IslandTabBar';
import { listAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { useIsland } from '@/lib/bannerSpace';
import { usePalette, useTypography } from '@/lib/theme';

export default function TabsLayout() {
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  // the tab is there once there is an account: without accounts the app is as before (docs/ACCOUNTS.md)
  const walletTab = useDbQuery(() => listAccounts().some((a) => !a.archived), ['accounts']);
  const island = useIsland();

  // Android: the floating island (wave 13, after Telegram); the screens scroll under it. iPhone keeps the
  // system bar: on iOS 26 it is the Liquid Glass one already
  if (island) {
    return (
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
        tabBar={(props) => <IslandTabBar {...props} walletTab={walletTab} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="stats" />
        <Tabs.Screen name="wallet" options={{ href: walletTab ? undefined : null }} />
        <Tabs.Screen name="settings" />
      </Tabs>
    );
  }

  return (
    <NativeTabs
      backgroundColor={c.bg}
      tintColor={c.accent}
      indicatorColor={c.surfaceAlt}
      // the default ripple is a bright white flash on the dark bar
      rippleColor={c.ripple}
      // four tabs: Material would hide the labels of the unselected ones
      labelVisibilityMode="labeled"
      labelStyle={{ color: c.muted, fontFamily: type.family, fontWeight: '500' }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('tabs.transactions')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="receipt_long" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Label>{t('tabs.stats')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.pie" md="pie_chart" />
      </NativeTabs.Trigger>
      {/* wave 11: the accounts screen (Artyom chose a tab over a card on the main screen, 2026-12-05) */}
      <NativeTabs.Trigger name="wallet" hidden={!walletTab}>
        <NativeTabs.Trigger.Label>{t('tabs.accounts')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="wallet.bifold" md="account_balance_wallet" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{t('tabs.settings')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
