import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PRODUCT_TYPES, type ProductType } from '@/lib/productTypes';
import { makeStyles } from '@/lib/theme';

import { Tap } from './Tap';

// types grouped by the section their default category is in, in the order of the category grid
const GROUPS = (() => {
  const groups = new Map<string, ProductType[]>();
  for (const [type, category] of Object.entries(PRODUCT_TYPES) as [ProductType, string][]) {
    const root = category.split('.')[0];
    groups.set(root, [...(groups.get(root) ?? []), type]);
  }
  return [...groups];
})();

/** «Что это за товар»: every product type as a chip, grouped by section; the current one is marked. */
export function TypePicker({
  visible,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: ProductType | null;
  onPick: (type: ProductType) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  if (!visible) return null;
  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={s.sheet}>
        <View style={s.handle} />
        <Text style={s.title}>{t('learn.pickType')}</Text>
        <ScrollView contentContainerStyle={s.content}>
          {GROUPS.map(([root, types]) => (
            <View key={root} style={s.group}>
              <Text style={s.groupTitle}>{t(`cat.${root}` as 'cat.food')}</Text>
              <View style={s.chips}>
                {types.map((type) => (
                  <Tap
                    key={type}
                    onPress={() => onPick(type)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: type === value }}
                    style={[s.chip, type === value && s.chipOn]}>
                    <Text style={[s.chipText, type === value && s.chipTextOn]}>{t(`ptype.${type}`)}</Text>
                  </Tap>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { maxHeight: '82%', backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 12 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.headline, color: c.text, paddingHorizontal: 8, marginBottom: 4 },
    content: { paddingHorizontal: 8, paddingBottom: 32, gap: 14 },
    group: { gap: 8 },
    groupTitle: { ...t.footnote, color: c.muted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: c.surface },
    chipOn: { backgroundColor: c.accent },
    chipText: { ...t.subhead, color: c.text },
    chipTextOn: { color: c.onAccent, fontWeight: '600' },
  }),
);
