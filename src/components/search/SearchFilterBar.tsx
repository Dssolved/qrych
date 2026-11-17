// The search screen's filters as a row of chips under the field (ROADMAP wave 8): a chip says what it filters
// by until something is chosen, then what is chosen, filled. A tap opens its sheet (SearchFilterSheets).
import { type ComponentRef, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { periodLabel } from '@/lib/period';
import { hasFilters, type SearchFilters } from '@/lib/search';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from '../Icon';
import { LIST_INSET } from '../listLayout';
import { Tap } from '../Tap';

export type FilterKey = 'period' | 'kind' | 'categories' | 'places' | 'tags' | 'amount';

/** «Small», «Small +2»: the first chosen value, and how many more. */
const firstAndMore = (list: string[]) => (list.length > 1 ? `${list[0]} +${list.length - 1}` : list[0]);

export function SearchFilterBar({ filters, onOpen, onReset }: { filters: SearchFilters; onOpen: (key: FilterKey) => void; onReset: () => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const s = useStyles();
  const c = usePalette();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const amount =
    filters.min != null && filters.max != null
      ? `${formatMoney(filters.min, { currency: false })} – ${formatMoney(filters.max)}`
      : filters.min != null
        ? t('search.amountFrom', { v: formatMoney(filters.min) })
        : filters.max != null
          ? t('search.amountTo', { v: formatMoney(filters.max) })
          : null;
  const chips: { key: FilterKey; label: string; value: string | null }[] = [
    { key: 'period', label: t('search.period'), value: filters.period ? periodLabel({ kind: filters.period.kind ?? 'custom', start: filters.period.start, end: filters.period.end }, loc) : null },
    { key: 'kind', label: t('search.bothKinds'), value: filters.kind ? t(filters.kind === 'income' ? 'summary.income' : 'summary.expenses') : null },
    { key: 'categories', label: t('search.categories'), value: filters.categories.length ? firstAndMore(filters.categories.map((id) => `${cats.icon(id)} ${cats.name(id)}`)) : null },
    { key: 'places', label: t('search.places'), value: filters.places.length ? firstAndMore(filters.places) : null },
    { key: 'tags', label: t('search.tags'), value: filters.tags.length ? firstAndMore(filters.tags) : null },
    { key: 'amount', label: t('search.amount'), value: amount },
  ];

  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.row} style={s.bar}>
      {chips.map(({ key, label, value }) => {
        const on = value != null;
        return (
          <Tap key={key} onPress={() => onOpen(key)} scaleTo={0.96} style={[s.chip, on && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
            <Text style={[s.text, on && s.textOn]} numberOfLines={1}>
              {value ?? label}
            </Text>
            <Icon name="expand" size={18} color={on ? c.onAccent : c.muted} />
          </Tap>
        );
      })}
      {hasFilters(filters) && (
        <Tap
          onPress={() => {
            onReset();
            // all the chips are plain again: back to the first
            scroll.current?.scrollTo({ x: 0, animated: true });
          }}
          scaleTo={0.96} style={s.reset} accessibilityRole="button">
          <Icon name="close" size={16} color={c.muted} />
          <Text style={s.resetText}>{t('search.reset')}</Text>
        </Tap>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    bar: { flexGrow: 0 },
    // on the screen's gutter, as the cards below
    row: { gap: 8, paddingHorizontal: LIST_INSET, paddingVertical: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      height: 36,
      paddingLeft: 14,
      paddingRight: 8,
      borderRadius: 999,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: c.border,
      maxWidth: 220,
    },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    text: { ...t.subhead, fontWeight: '500', color: c.text, flexShrink: 1 },
    textOn: { color: c.onAccent, fontWeight: '600' },
    reset: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 10 },
    resetText: { ...t.subhead, fontWeight: '500', color: c.muted },
  }),
);
