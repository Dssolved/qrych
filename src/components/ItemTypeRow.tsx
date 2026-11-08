import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { Toggle } from './ui';

/**
 * «Тип: Соки · Нацкаталог ›» in the item sheet: a tap says what the product really is. With `always`,
 * a switch under it makes the pick a rule for the whole type (variant B of DECISIONS «Обучение»).
 */
export function ItemTypeRow({
  type,
  source,
  onPress,
  always,
}: {
  type: ProductType | null;
  source: 'user' | 'catalog' | 'dictionary' | null;
  onPress: () => void;
  always?: { label: string; value: boolean; onChange: (value: boolean) => void };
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
      {always && <AlwaysRow {...always} />}
    </View>
  );
}

/** «Всегда для „Соки“» / «Всегда для „Magnum“»: makes the next category pick a rule (variant B). */
export function AlwaysRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Tap highlight onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} style={s.row}>
      <Icon name="refresh" size={20} color={c.muted} />
      <Text style={s.text} numberOfLines={1}>
        {label}
      </Text>
      <Toggle value={value} />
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
