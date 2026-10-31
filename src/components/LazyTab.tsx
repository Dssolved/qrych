import { useIsFocused } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';

import { perfMark } from '@/lib/perf';
import { usePalette } from '@/lib/theme';

/**
 * Native tabs mount every tab screen at startup; this renders a tab's content only once it has
 * been opened, so heavy screens (stats: queries, charts) don't delay the app's first frame.
 */
export function LazyTab({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  const c = usePalette();
  const [visited, setVisited] = useState(focused);
  // remembering "was opened" from a previous render — the documented setState-during-render pattern
  if (focused && !visited) {
    perfMark('tab');
    setVisited(true);
  }
  return visited ? children : <View style={{ flex: 1, backgroundColor: c.bg }} />;
}
