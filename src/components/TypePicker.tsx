import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DEFAULT_CATEGORIES } from '@/db/defaultCategories';
import { typeCategoryId } from '@/db/repo';
import { PRODUCT_TYPES, type ProductType } from '@/lib/productTypes';
import { makeStyles, usePalette } from '@/lib/theme';

import { CategoryChip } from './CategoryChip';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { Button } from './ui';

const ICONS = new Map(DEFAULT_CATEGORIES.map((c) => [c.key, c.icon]));

type Group = { root: string; loose: ProductType[]; subs: [string, ProductType[]][] };

// sections of the category grid in the grid's order. A subcategory with several types gets its own
// heading («🍼 Молочное: Молоко, Кефир…»); one with a single type would only repeat its name
// («Обувь: Обувь»), so such types go together in one row at the top of the section
const GROUPS: Group[] = (() => {
  const roots = new Map<string, Map<string, ProductType[]>>();
  for (const [type, category] of Object.entries(PRODUCT_TYPES) as [ProductType, string][]) {
    const root = category.split('.')[0];
    const subs = roots.get(root) ?? new Map<string, ProductType[]>();
    subs.set(category, [...(subs.get(category) ?? []), type]);
    roots.set(root, subs);
  }
  return [...roots].map(([root, subs]) => {
    const all = [...subs];
    return {
      root,
      loose: all.filter(([category, types]) => category === root || types.length === 1).flatMap(([, types]) => types),
      subs: all.filter(([category, types]) => category !== root && types.length > 1),
    };
  });
})();

/**
 * «Тип товара»: every product type as a chip, grouped by section; the current one is checked.
 * fromCatalog: the type came from the national catalog — another pick asks first, in the same sheet.
 */
export function TypePicker(props: {
  visible: boolean;
  value: ProductType | null;
  fromCatalog?: boolean;
  onPick: (type: ProductType) => void;
  onClose: () => void;
}) {
  return props.visible ? <TypeSheet {...props} /> : null;
}

function TypeSheet({
  value,
  fromCatalog,
  onPick,
  onClose,
}: {
  value: ProductType | null;
  fromCatalog?: boolean;
  onPick: (type: ProductType) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const [confirming, setConfirming] = useState<ProductType | null>(null);
  const pick = (type: ProductType) => {
    if (type === value) return onClose();
    if (fromCatalog && value) return setConfirming(type);
    onPick(type);
  };

  const chip = (type: ProductType) => {
    const on = type === value;
    return (
      <Tap key={type} onPress={() => pick(type)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
        {on && <Icon name="check" size={16} color={c.onAccent} />}
        <Text style={[s.chipText, on && s.chipTextOn]}>{t(`ptype.${type}`)}</Text>
      </Tap>
    );
  };

  // one Modal for both steps: a second one would slide in over a sheet that has already vanished
  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      {confirming && value ? (
        <View style={[s.sheet, s.confirm]}>
          <View style={s.handle} />
          <Text style={s.confirmTitle}>{t('learn.changeTypeQuestion', { to: t(`ptype.${confirming}`) })}</Text>
          <Text style={s.confirmText}>{t('learn.changeTypeHint', { from: t(`ptype.${value}`), to: t(`ptype.${confirming}`) })}</Text>
          <CategoryChip id={typeCategoryId(confirming)} />
          <View style={s.buttons}>
            <Button title={t('learn.changeTypeNo')} onPress={() => setConfirming(null)} style={{ flex: 1 }} />
            <Button title={t('learn.changeTypeYes')} variant="primary" onPress={() => onPick(confirming)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={s.sheet}>
          <View style={s.handle} />
          <View style={s.head}>
            <Text style={s.title}>{t('learn.pickType')}</Text>
            {value && <Text style={s.current}>{t('learn.typeNow', { type: t(`ptype.${value}`) })}</Text>}
          </View>
          <ScrollView contentContainerStyle={s.content}>
            {GROUPS.map(({ root, loose, subs }) => (
              <View key={root} style={s.group}>
                <Text style={s.groupTitle}>{`${ICONS.get(root) ?? ''} ${t(`cat.${root}` as 'cat.food')}`}</Text>
                {loose.length > 0 && <View style={s.chips}>{loose.map(chip)}</View>}
                {subs.map(([category, types]) => (
                  <View key={category} style={s.sub}>
                    <Text style={s.subTitle}>{`${ICONS.get(category) ?? ''} ${t(`cat.${category.replace('.', '/')}` as 'cat.food')}`}</Text>
                    <View style={s.chips}>{types.map(chip)}</View>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        </View>
      )}
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { maxHeight: '82%', backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 12 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    head: { paddingHorizontal: 8, paddingBottom: 12, gap: 2 },
    title: { ...t.title, color: c.text },
    current: { ...t.subhead, color: c.muted },
    content: { paddingHorizontal: 4, paddingBottom: 32, gap: 12 },
    // each section a card of its own: its name stays readable above its types
    group: { gap: 12, padding: 14, borderRadius: 18, backgroundColor: c.surface },
    groupTitle: { ...t.headline, color: c.text },
    sub: { gap: 8 },
    subTitle: { ...t.subhead, fontWeight: '600', color: c.muted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: c.surfaceAlt },
    chipOn: { backgroundColor: c.accent },
    chipText: { ...t.subhead, color: c.text },
    chipTextOn: { color: c.onAccent, fontWeight: '600' },
    confirm: { paddingHorizontal: 16, paddingBottom: 32, gap: 8 },
    confirmTitle: { ...t.title, color: c.text },
    confirmText: { ...t.body, color: c.muted },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  }),
);
