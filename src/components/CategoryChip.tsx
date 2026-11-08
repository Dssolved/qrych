import { StyleSheet, Text, View } from 'react-native';

import { useCategories } from '@/hooks/useCategories';
import { makeStyles } from '@/lib/theme';

/** «🐟 Рыба» as a small plate: a category inside a sentence, so its name never needs declining. */
export function CategoryChip({ id }: { id: number | null }) {
  const cats = useCategories();
  const s = useStyles();
  if (id == null) return null;
  return (
    <View style={s.chip}>
      <Text style={s.text} numberOfLines={1}>{`${cats.icon(id)} ${cats.fullName(id)}`}</Text>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    chip: { alignSelf: 'flex-start', flexShrink: 1, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: c.surfaceAlt },
    text: { ...t.subhead, fontWeight: '600', color: c.text },
  }),
);
