import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';

/**
 * «Тип: Соки · Нацкаталог ›» in the item sheet: a tap says what the product really is.
 */
export function ItemTypeRow({
  type,
  source,
  onPress,
}: {
  type: ProductType | null;
  source: 'user' | 'catalog' | 'dictionary' | null;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const from = source === 'user' ? t('learn.fromUser') : source === 'catalog' ? t('learn.fromCatalog') : source === 'dictionary' ? t('learn.fromDictionary') : null;
  return (
    <View>
      <Tap highlight onPress={onPress} accessibilityRole="button" style={s.row}>
        <Icon name="category" size={20} color={c.muted} />
        <Text style={s.text} numberOfLines={1}>
          {type ? t('learn.type', { type: t(`ptype.${type}`) }) : t('learn.typeNone')}
          {from && <Text style={s.from}>{` · ${from}`}</Text>}
        </Text>
        <Icon name="chevronRight" size={20} color={c.faint} />
      </Tap>
    </View>
  );
}

/** A row of the item sheet that leads on: «Цена: 1 250 ₸ ›» corrects what the line cost, «История товара · 5 раз ›» opens every purchase of it. */
export function ItemLinkRow({ icon, text, onPress }: { icon: IconName; text: string; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Tap highlight onPress={onPress} accessibilityRole="button" style={s.row}>
      <Icon name={icon} size={20} color={c.muted} />
      <Text style={s.text} numberOfLines={1}>
        {text}
      </Text>
      <Icon name="chevronRight" size={20} color={c.faint} />
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 12 },
    text: { ...t.body, color: c.text, flex: 1 },
    from: { color: c.muted },
  }),
);
