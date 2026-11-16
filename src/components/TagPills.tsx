import { StyleSheet, Text, View } from 'react-native';

import { useTagColor } from '@/hooks/useTagColor';
import { makeStyles } from '@/lib/theme';

/**
 * An operation's tags as outlined pills, as in the field they are edited in; `small` for list rows, `medium` between
 * the two (the Stats «Теги» block: the small ones looked lost there, the full ones too big — Artyom, 2026-11-16);
 * `max` keeps one short, the rest becomes "+N".
 */
export function TagPills({ tags, max, small, medium }: { tags: string[]; max?: number; small?: boolean; medium?: boolean }) {
  const s = useStyles();
  const colorOf = useTagColor();
  const shown = max != null ? tags.slice(0, max) : tags;
  return (
    <View style={[s.row, small && s.rowSmall, max != null && s.rowCompact]}>
      {shown.map((tag) => (
        <View key={tag} style={[s.pill, small && s.pillSmall, medium && s.pillMedium, { borderColor: colorOf(tag) }]}>
          <Text style={[s.text, small && s.textSmall, medium && s.textMedium, { color: colorOf(tag) }]} numberOfLines={1}>
            {tag}
          </Text>
        </View>
      ))}
      {shown.length < tags.length && <Text style={[s.more, small && s.moreSmall]}>{`+${tags.length - shown.length}`}</Text>}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    rowSmall: { gap: 4 },
    // one line in a list row: never stacked, and the title gives way first
    rowCompact: { flexWrap: 'nowrap', flexShrink: 0 },
    pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 200 },
    pillSmall: { paddingHorizontal: 7, paddingVertical: 1, maxWidth: 96 },
    pillMedium: { paddingHorizontal: 8, paddingVertical: 2, maxWidth: 150 },
    text: { ...t.subhead },
    textSmall: { ...t.tag },
    textMedium: { ...t.caption, fontWeight: '600' },
    more: { ...t.subhead, color: c.muted },
    moreSmall: { ...t.tag },
  }),
);
