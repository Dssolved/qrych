import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { clearStoreCategory, listStoreRules } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles, usePalette } from '@/lib/theme';

import { Card, IconButton } from './ui';

/**
 * Stores whose receipts go whole into one category («Narxoz — всегда „Столовая“ ×»), set by answering
 * «да» after «Всё в одну категорию». Hidden while there are none.
 */
export function StoreRules() {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const cats = useCategories();
  const rules = useDbQuery(listStoreRules, ['category_rules', 'merchants', 'transactions']);
  if (!rules.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.title}>{t('learn.storeRules')}</Text>
      <Card style={s.list}>
        {rules.map((r, i) => (
          <View key={r.bin} style={[s.row, i > 0 && s.divider]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.name} numberOfLines={1}>
                {r.name}
              </Text>
              <Text style={s.category} numberOfLines={1}>
                {`${cats.icon(r.categoryId)} ${cats.fullName(r.categoryId)}`}
              </Text>
            </View>
            <IconButton icon="close" size={20} color={c.faint} onPress={() => clearStoreCategory(r.bin)} label={t('common.delete')} />
          </View>
        ))}
      </Card>
      <Text style={s.hint}>{t('learn.storeRulesHint')}</Text>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    title: { ...t.headline, color: c.text, paddingHorizontal: 4, marginTop: 12 },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingLeft: 16, paddingRight: 8, paddingVertical: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    name: { ...t.body, color: c.text },
    category: { ...t.footnote, color: c.muted },
    hint: { ...t.footnote, color: c.muted, paddingHorizontal: 4 },
  }),
);
