import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

import { usePalette, useTypography } from '@/lib/theme';

export default function TabsLayout() {
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  return (
    <NativeTabs
      backgroundColor={c.bg}
      tintColor={c.accent}
      indicatorColor={c.surfaceAlt}
      // the default ripple is a bright white flash on the dark bar
      rippleColor={c.ripple}
      labelStyle={{ color: c.muted, fontFamily: type.family, fontWeight: '500' }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('tabs.transactions')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="receipt_long" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Label>{t('tabs.stats')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.pie" md="pie_chart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{t('tabs.settings')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
