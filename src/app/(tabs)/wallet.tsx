import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountsOverview } from '@/components/AccountsOverview';
import { useTabBannerFloor } from '@/lib/bannerSpace';
import { usePalette } from '@/lib/theme';

/** The accounts screen as a fourth tab (wave 11, one of the two places QRych Dev compares). */
export default function WalletTab() {
  const insets = useSafeAreaInsets();
  // the bottom banners stand on this tab's bottom edge, over the tab bar
  const [floorRef, onFloorLayout] = useTabBannerFloor();
  const c = usePalette();
  return (
    <View ref={floorRef} onLayout={onFloorLayout} style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <AccountsOverview title />
    </View>
  );
}
