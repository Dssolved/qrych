import { useSettings } from '@/lib/settings';
import { categoryColor, usePalette } from '@/lib/theme';

/** A tag's color: the one picked in settings, else the accent. */
export function useTagColor() {
  const c = usePalette();
  const { tagColors } = useSettings();
  return (tag: string) => (tagColors[tag] ? categoryColor(c, tagColors[tag]).color : c.accent);
}
