import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import { listAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { useSettings } from '@/lib/settings';
import { usePalette, useTypography } from '@/lib/theme';

export default function TabsLayout() {
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  const place = useSettings().devAccountsPlace;
  const any = useDbQuery(() => listAccounts().some((a) => !a.archived), ['accounts']);
  const walletTab = place === 'tab' && any;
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
      {/* wave 11: the accounts screen as a tab, once there are accounts (QRych Dev compares it with a card on the main screen) */}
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
