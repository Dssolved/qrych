import { useLocalSearchParams } from 'expo-router';

import { SliceScreen, type SliceParams } from '@/components/SliceScreen';

/** One place — a receipt's store, a push's shop, "Где" of a manual entry: how much went there, on what, visit by visit. */
export default function PlaceScreen() {
  const params = useLocalSearchParams<SliceParams & { name: string }>();
  return <SliceScreen slice={{ by: 'place', value: params.name }} title={params.name} params={params} />;
}
