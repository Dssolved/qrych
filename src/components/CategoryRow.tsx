import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Category } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { EmojiTile } from './ui';

export const CATEGORY_ROW_HEIGHT = 60;

/** Emoji, name, number of subcategories; a drag grip for active ones, a chevron for archived. */
export function CategoryRow({ cat, handle, onPress }: { cat: Category; handle?: ReactNode; onPress: () => void }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const subs = cats.children(cat.id).length;
  return (
    <View style={s.row}>
      <Tap highlight onPress={onPress} style={[s.rowMain, cat.archived && { opacity: 0.55 }]}>
        <EmojiTile emoji={cat.icon} colorKey={cats.colorKey(cat.id)} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={1}>
            {cats.name(cat.id)}
          </Text>
          {cat.parentId == null && subs > 0 && <Text style={s.sub}>{t('categories.subs', { count: subs })}</Text>}
        </View>
        {!handle && <Icon name="chevronRight" size={22} color={c.faint} />}
      </Tap>
      {handle}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
    rowMain: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14 },
    name: { ...t.body, color: c.text },
    sub: { ...t.footnote, color: c.muted },
  }),
);
