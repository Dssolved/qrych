import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_ROW_HEIGHT, CategoryRow } from '@/components/CategoryRow';
import { SortableList } from '@/components/SortableList';
import { Button, Card, Segmented } from '@/components/ui';
import { reorderCategories } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles } from '@/lib/theme';

export default function CategoriesScreen() {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const [kind, setKind] = useState<Kind>('expense');

  const all = cats.allRoots(kind);
  const active = all.filter((x) => !x.archived);
  const archived = all.filter((x) => x.archived);
  const open = (id: number) => router.push({ pathname: '/categories/[id]', params: { id: String(id) } });

  return (
    <ScrollView contentContainerStyle={s.content}>
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: t('summary.expenses') },
          { value: 'income', label: t('summary.income') },
        ]}
      />

      <Card style={s.list}>
        <SortableList
          data={active}
          keyOf={(x) => x.id}
          rowHeight={CATEGORY_ROW_HEIGHT}
          onReorder={reorderCategories}
          renderRow={(cat, handle) => <CategoryRow cat={cat} handle={handle} onPress={() => open(cat.id)} />}
        />
      </Card>
      <Text style={s.hint}>{t('categories.dragHint')}</Text>

      <Button
        title={t('categories.add')}
        icon="add"
        onPress={() => router.push({ pathname: '/categories/[id]', params: { id: 'new', kind } })}
      />

      {archived.length > 0 && (
        <>
          <Text style={s.section}>{t('categories.archived')}</Text>
          <Card style={s.list}>
            {archived.map((cat) => (
              <View key={cat.id} style={{ height: CATEGORY_ROW_HEIGHT }}>
                <CategoryRow cat={cat} onPress={() => open(cat.id)} />
              </View>
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    list: { padding: 0, overflow: 'hidden' },
    hint: { ...t.footnote, color: c.muted, textAlign: 'center' },
    section: { ...t.headline, color: c.text, marginTop: 8 },
  }),
);
