import { useLocalSearchParams } from 'expo-router';

import { SliceScreen, type SliceParams } from '@/components/SliceScreen';

/** One product (key: its NTIN or the receipt's raw line): every purchase of it, where, how much. */
export default function ProductScreen() {
  const params = useLocalSearchParams<SliceParams & { key: string; name: string }>();
  return <SliceScreen slice={{ by: 'product', value: params.key }} title={params.name} params={params} />;
}
