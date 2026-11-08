import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CATEGORY_ROW_HEIGHT, CategoryRow } from '@/components/CategoryRow';
import { ConfirmSheet } from '@/components/ConfirmSheet';
import { DeleteOperationsOption } from '@/components/DeleteOperationsOption';
import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Button, Card, Segmented } from '@/components/ui';
import { deleteAllCategories, operationsInCategories, reorderCategories, resetCategories } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

export default function CategoriesScreen() {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const [kind, setKind] = useState<Kind>('expense');
  const { dragging, scrollProps } = useDragScrollLock();
  const [resetAsk, setResetAsk] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [withOperations, setWithOperations] = useState(false);
  const operations = useDbQuery(operationsInCategories, ['items', 'categories']);

  const all = cats.allRoots(kind).filter((x) => !x.deleted);
  const active = all.filter((x) => !x.archived);
  const archived = all.filter((x) => x.archived);
  const open = (id: number) => openScreen({ pathname: '/categories/[id]', params: { id: String(id) } });

  return (
    <Animated.ScrollView animatedProps={scrollProps} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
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
          dragging={dragging}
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
        onPress={() => openScreen({ pathname: '/categories/[id]', params: { id: 'new', kind } })}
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

      <Button title={t('categories.reset')} icon="refresh" onPress={() => setResetAsk(true)} />
      <Button title={t('categories.deleteAll')} variant="danger" onPress={() => setDeleteAsk(true)} />

      <ConfirmSheet
        visible={resetAsk}
        title={t('categories.resetTitle')}
        lines={[t('categories.resetText')]}
        confirm={t('categories.resetConfirm')}
        onClose={() => setResetAsk(false)}
        onConfirm={() => {
          setResetAsk(false);
          resetCategories();
        }}
      />
      <ConfirmSheet
        visible={deleteAsk}
        title={t('categories.deleteAllTitle')}
        lines={[t('categories.deleteAllText')]}
        confirm={t('common.delete')}
        danger
        onClose={() => setDeleteAsk(false)}
        onConfirm={() => {
          setDeleteAsk(false);
          deleteAllCategories(withOperations);
        }}>
        {operations > 0 && (
          <DeleteOperationsOption
            title={t('categories.deleteOperations', { n: operations })}
            hint={t(withOperations ? 'categories.deleteAllOn' : 'categories.deleteAllOff')}
            value={withOperations}
            onChange={setWithOperations}
          />
        )}
      </ConfirmSheet>
    </Animated.ScrollView>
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
