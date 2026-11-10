import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { CategoryChip } from './CategoryChip';
import { Tap } from './Tap';

/**
 * What a category pick could mean beyond this item or receipt (DECISIONS «Автокатегории: Нацкаталог и типы товара»,
 * «Категория позиции: только в этом чеке»). For an item the whole type is offered only when it goes elsewhere now.
 */
export type Learning =
  | { kind: 'item'; itemId: number; item: string; categoryId: number; type: ProductType | null; current: number | null; count: number }
  | { kind: 'store'; bin: string; store: string; categoryId: number; count: number };

/** The item pick reaches the whole type: «всё молоко» is one of the answers. */
const offersType = (l: Learning): l is Extract<Learning, { kind: 'item' }> & { type: ProductType } =>
  l.kind === 'item' && l.type != null && l.current !== l.categoryId;

/**
 * After a pick that could mean more than this item or receipt nothing has changed yet: it asks «only in this receipt,
 * this product everywhere, or all milk» or «only this receipt, or this one and the store's next ones»; closing it
 * changes nothing.
 */
type Answers = { onHere: () => void; onOne: () => void; onAll: () => void; onClose: () => void };

export function LearnSheet({ learning, ...answers }: { learning: Learning | undefined } & Answers) {
  return (
    <BottomSheet visible={!!learning} onClose={answers.onClose}>
      {learning && <Content learning={learning} {...answers} />}
    </BottomSheet>
  );
}

function Content({ learning, onHere, onOne, onAll }: { learning: Learning } & Answers) {
  const { t } = useTranslation();
  const s = useStyles();
  if (learning.kind === 'store') {
    const count = learning.count > 0 ? t('learn.movedReceipts', { count: learning.count }) : null;
    return (
      <View style={s.body}>
        <What subject={t('learn.receiptOf', { store: learning.store })} into={t('learn.wholeInto')} categoryId={learning.categoryId} />
        <Text style={s.question}>{t('learn.receiptQuestion', { store: learning.store })}</Text>
        <Option title={t('learn.onlyReceipt')} onPress={onOne}>
          <Text style={s.muted}>{t('learn.onlyReceiptHint', { store: learning.store })}</Text>
        </Option>
        <Option title={t('learn.thisAndNext', { store: learning.store })} onPress={onAll}>
          <Text style={s.muted}>{t('learn.wholeStoreHint')}</Text>
          {count && <Text style={s.count}>{count}</Text>}
        </Option>
      </View>
    );
  }

  const withType = offersType(learning);
  const count = learning.count > 0 ? t('learn.moved', { count: learning.count }) : null;
  return (
    <View style={s.body}>
      <What subject={learning.item} into={t('learn.into')} categoryId={learning.categoryId} />
      <Text style={s.question}>{t('learn.nextTime')}</Text>
      <Option title={t('learn.onlyHere')} onPress={onHere}>
        <Text style={s.muted}>{t('learn.onlyHereHint')}</Text>
      </Option>
      <Option title={t('learn.onlyProduct')} onPress={onOne}>
        {!withType ? (
          <Text style={s.muted}>{t('learn.onlyProductEverywhere')}</Text>
        ) : learning.current != null ? (
          <View style={s.inline}>
            <Text style={s.muted}>{t('learn.onlyProductHint')}</Text>
            <CategoryChip id={learning.current} />
          </View>
        ) : (
          <Text style={s.muted}>{t('learn.onlyProductHintNone')}</Text>
        )}
      </Option>
      {withType && (
        <Option title={t(`ptypeAll.${learning.type}`)} onPress={onAll}>
          <Text style={s.muted}>{t('learn.allTypeHint')}</Text>
          {count && <Text style={s.count}>{count}</Text>}
        </Option>
      )}
    </View>
  );
}

function What({ subject, into, categoryId }: { subject: string; into: string; categoryId: number }) {
  const s = useStyles();
  return (
    <View style={s.what}>
      <Text style={s.subject} numberOfLines={2}>
        {subject}
      </Text>
      <View style={s.inline}>
        <Text style={s.muted}>{into}</Text>
        <CategoryChip id={categoryId} />
      </View>
    </View>
  );
}

function Option({ title, onPress, children }: { title: string; onPress: () => void; children: ReactNode }) {
  const s = useStyles();
  return (
    <Tap highlight scaleTo={0.98} onPress={onPress} accessibilityRole="button" style={s.option}>
      <Text style={s.optionTitle}>{title}</Text>
      {children}
    </Tap>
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
