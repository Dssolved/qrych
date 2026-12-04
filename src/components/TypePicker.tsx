import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, SlideInDown } from 'react-native-reanimated';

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
export function TypeChooser({
  value,
  fromCatalog,
  onPick,
  onBack,
}: {
  value: ProductType | null;
  fromCatalog?: boolean;
  onPick: (type: ProductType) => void;
  /** back to the categories, in the same sheet */
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const [confirming, setConfirming] = useState<ProductType | null>(null);
  const pick = (type: ProductType) => {
    if (type === value) return onBack();
    if (fromCatalog && value) return setConfirming(type);
    onPick(type);
  };

  // the list stays built under the question: «Нет» only takes the question away, nothing is drawn anew
  return (
    <View style={s.list}>
      <View style={s.head}>
        <Tap onPress={onBack} hitSlop={8} accessibilityRole="button" style={s.back}>
          <Icon name="chevronLeft" size={20} color={c.muted} />
          <Text style={s.backText}>{t('learn.backToCategories')}</Text>
        </Tap>
        <Text style={s.title}>{t('learn.pickType')}</Text>
        {value && <Text style={s.current}>{t('learn.typeNow', { type: t(`ptype.${value}`) })}</Text>}
      </View>
      <TypeGroups isOn={(type) => type === value} onPick={pick} />
      {confirming && value && (
        <Animated.View entering={SlideInDown.duration(220)} exiting={FadeOut.duration(150)} style={s.confirm}>
          <Text style={s.confirmTitle}>{t('learn.changeTypeQuestion', { to: t(`ptype.${confirming}`) })}</Text>
          <Text style={s.confirmText}>{t('learn.changeTypeHint', { from: t(`ptype.${value}`), to: t(`ptype.${confirming}`) })}</Text>
          <CategoryChip id={typeCategoryId(confirming)} />
          <View style={s.buttons}>
            <Button title={t('learn.changeTypeNo')} onPress={() => setConfirming(null)} style={{ flex: 1 }} />
            <Button title={t('learn.changeTypeYes')} variant="primary" onPress={() => onPick(confirming)} style={{ flex: 1 }} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Every product type as a chip, grouped by the template's sections, in a scroll; the checked ones by `isOn`.
 * `first`: a section put first; `top`: a card above the sections (types picked out for this case).
 */
export function TypeGroups({
  isOn,
  onPick,
  first,
  top,
  bottomInset = 0,
}: {
  isOn: (type: ProductType) => boolean;
  onPick: (type: ProductType) => void;
  first?: string | null;
  top?: { title: string; types: ProductType[] };
  /** room under the last section for a panel over the list */
  bottomInset?: number;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const chip = (type: ProductType) => {
    const on = isOn(type);
    return (
      <Tap key={type} onPress={() => onPick(type)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
        {on && <Icon name="check" size={16} color={c.onAccent} />}
        <Text style={[s.chipText, on && s.chipTextOn]}>{t(`ptype.${type}`)}</Text>
      </Tap>
    );
  };
  const groups = first ? [...GROUPS.filter((g) => g.root === first), ...GROUPS.filter((g) => g.root !== first)] : GROUPS;
  return (
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: 32 + bottomInset }]}>
      {top && top.types.length > 0 && (
        <View style={s.group}>
          <Text style={s.groupTitle}>{top.title}</Text>
          <View style={s.chips}>{top.types.map(chip)}</View>
        </View>
      )}
      {groups.map(({ root, loose, subs }) => (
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
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    list: { flex: 1 },
    head: { paddingBottom: 12, gap: 2 },
    back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginLeft: -4, marginBottom: 6 },
    backText: { ...t.subhead, color: c.muted },
    title: { ...t.title, color: c.text },
    current: { ...t.subhead, color: c.muted },
    content: { paddingBottom: 32, gap: 12 },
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
    // a panel over the bottom of the list, in the sheet's own color
    confirm: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 16, paddingBottom: 8, gap: 8, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    confirmTitle: { ...t.title, color: c.text },
    confirmText: { ...t.body, color: c.muted },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  }),
);
