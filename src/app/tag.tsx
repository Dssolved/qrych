import { useLocalSearchParams } from 'expo-router';

import { SliceScreen, type SliceParams } from '@/components/SliceScreen';

/** One tag: how much of the items carrying it went in a period and in all, over time, by category and place, by operation. */
export default function TagScreen() {
  const params = useLocalSearchParams<SliceParams & { name: string }>();
  return <SliceScreen slice={{ by: 'tag', value: params.name }} title={params.name} params={params} />;
}
