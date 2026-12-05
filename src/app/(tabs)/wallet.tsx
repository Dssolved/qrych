import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountsOverview } from '@/components/AccountsOverview';
import { usePalette } from '@/lib/theme';

/** The accounts screen as a fourth tab (wave 11, one of the two places QRych Dev compares). */
export default function WalletTab() {
  const insets = useSafeAreaInsets();
  const c = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <AccountsOverview title />
    </View>
  );
}
