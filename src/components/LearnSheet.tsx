import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles } from '@/lib/theme';

import { CategoryChip } from './CategoryChip';
import { Tap } from './Tap';

/** What a category pick could mean beyond this item or receipt (DECISIONS «Автокатегории: Нацкаталог и типы товара»). */
export type Learning =
  | { kind: 'type'; type: ProductType; item: string; categoryId: number; current: number | null; count: number }
  | { kind: 'store'; bin: string; store: string; categoryId: number; count: number };

/**
 * After a pick: says what just happened («Молоко Mileo теперь в [🐟 Рыба]») and asks about next time with two
 * answers spelled out. Closing it is the first answer: only this product, or this receipt sorted item by item.
 */
export function LearnSheet({ learning, onAll, onClose }: { learning: Learning | undefined; onAll: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  if (!learning) return null;
  const isType = learning.kind === 'type';
  const count = learning.count > 0 ? t(isType ? 'learn.moved' : 'learn.movedReceipts', { count: learning.count }) : null;

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={s.handle} />

        <View style={s.what}>
          <Text style={s.subject} numberOfLines={2}>
            {isType ? learning.item : t('learn.receiptOf', { store: learning.store })}
          </Text>
          <View style={s.inline}>
            <Text style={s.muted}>{t('learn.nowIn')}</Text>
            <CategoryChip id={learning.categoryId} />
          </View>
        </View>

        <Text style={s.question}>{isType ? t('learn.nextTime') : t('learn.nextReceipts', { store: learning.store })}</Text>

        <Tap highlight scaleTo={0.98} onPress={onClose} accessibilityRole="button" style={s.option}>
          <Text style={s.optionTitle}>{isType ? t('learn.onlyProduct') : t('learn.byItems')}</Text>
          {isType ? (
            learning.current != null ? (
              <View style={s.inline}>
                <Text style={s.muted}>{t('learn.onlyProductHint')}</Text>
                <CategoryChip id={learning.current} />
              </View>
            ) : (
              <Text style={s.muted}>{t('learn.onlyProductHintNone')}</Text>
            )
          ) : (
            <Text style={s.muted}>{t('learn.byItemsHint')}</Text>
          )}
        </Tap>

        <Tap highlight scaleTo={0.98} onPress={onAll} accessibilityRole="button" style={s.option}>
          <Text style={s.optionTitle}>{isType ? t(`ptypeAll.${learning.type}`) : t('learn.wholeStore')}</Text>
          <Text style={s.muted}>{isType ? t('learn.allTypeHint') : t('learn.wholeStoreHint')}</Text>
          {count && <Text style={s.count}>{count}</Text>}
        </Tap>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, gap: 10 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    what: { gap: 6, paddingBottom: 4 },
    subject: { ...t.body, color: c.text },
    inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    muted: { ...t.subhead, color: c.muted },
    question: { ...t.title, color: c.text, marginTop: 6 },
    option: { gap: 6, padding: 16, borderRadius: 16, backgroundColor: c.surface },
    optionTitle: { ...t.headline, color: c.text },
    count: { ...t.footnote, color: c.muted },
  }),
);
