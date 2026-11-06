import { StyleSheet, Text, View } from 'react-native';

import { makeStyles } from '@/lib/theme';

/** An operation's tags as outlined pills; `max` keeps a list row short, the rest becomes "+N". */
export function TagPills({ tags, max }: { tags: string[]; max?: number }) {
  const s = useStyles();
  const shown = max != null ? tags.slice(0, max) : tags;
  return (
    <View style={[s.row, max != null && s.rowCompact]}>
      {shown.map((tag) => (
        <View key={tag} style={s.pill}>
          <Text style={s.text} numberOfLines={1}>
            {tag}
          </Text>
        </View>
      ))}
      {shown.length < tags.length && <Text style={s.more}>{`+${tags.length - shown.length}`}</Text>}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
    // one line in a list row: never stacked, and the title gives way first
    rowCompact: { flexWrap: 'nowrap', flexShrink: 0 },
    pill: { borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1, maxWidth: 96 },
    text: { ...t.tag, color: c.accent },
    more: { ...t.tag, color: c.muted },
  }),
);
