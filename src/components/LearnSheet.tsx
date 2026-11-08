import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { CategoryChip } from './CategoryChip';
import { Tap } from './Tap';

/** What a category pick could mean beyond this item or receipt (DECISIONS «Автокатегории: Нацкаталог и типы товара»). */
export type Learning =
  | { kind: 'type'; type: ProductType; item: string; categoryId: number; current: number | null; count: number }
  | { kind: 'store'; bin: string; store: string; categoryId: number; count: number };

/**
 * After an item's pick: says what just happened («Молоко Mileo теперь в [🐟 Рыба]») and asks about next time;
 * closing it is the first answer, only this product. After «Всё в одну категорию» nothing has changed yet: it asks
 * «only this receipt, or this one and the store's next ones», and closing it changes nothing.
 */
type Answers = { onOne: () => void; onAll: () => void; onClose: () => void };

export function LearnSheet({ learning, ...answers }: { learning: Learning | undefined } & Answers) {
  return (
    <BottomSheet visible={!!learning} onClose={answers.onClose}>
      {learning && <Content learning={learning} {...answers} />}
    </BottomSheet>
  );
}

function Content({ learning, onOne, onAll, onClose }: { learning: Learning } & Answers) {
  const { t } = useTranslation();
  const s = useStyles();
  const isType = learning.kind === 'type';
  const count = learning.count > 0 ? t(isType ? 'learn.moved' : 'learn.movedReceipts', { count: learning.count }) : null;

  return (
    <View style={s.body}>
        <View style={s.what}>
          <Text style={s.subject} numberOfLines={2}>
            {isType ? learning.item : t('learn.receiptOf', { store: learning.store })}
          </Text>
          <View style={s.inline}>
            <Text style={s.muted}>{isType ? t('learn.nowIn') : t('learn.wholeInto')}</Text>
            <CategoryChip id={learning.categoryId} />
          </View>
        </View>

        <Text style={s.question}>{isType ? t('learn.nextTime') : t('learn.receiptQuestion', { store: learning.store })}</Text>

        <Tap highlight scaleTo={0.98} onPress={isType ? onClose : onOne} accessibilityRole="button" style={s.option}>
          <Text style={s.optionTitle}>{isType ? t('learn.onlyProduct') : t('learn.onlyReceipt')}</Text>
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
            <Text style={s.muted}>{t('learn.onlyReceiptHint', { store: learning.store })}</Text>
          )}
        </Tap>

        <Tap highlight scaleTo={0.98} onPress={onAll} accessibilityRole="button" style={s.option}>
          <Text style={s.optionTitle}>{isType ? t(`ptypeAll.${learning.type}`) : t('learn.thisAndNext', { store: learning.store })}</Text>
          <Text style={s.muted}>{isType ? t('learn.allTypeHint') : t('learn.wholeStoreHint')}</Text>
          {count && <Text style={s.count}>{count}</Text>}
        </Tap>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    body: { gap: 10, paddingBottom: 4 },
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
