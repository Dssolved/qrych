// One sheet for whichever filter chip was tapped (SearchFilterBar). A choice applies at once — the results
// behind the sheet follow — and the button says how many there are now; it only closes the sheet.
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { customPeriod, parseDay, type Period, periodAt, periodKey, periodLabel, shiftPeriod } from '@/lib/period';
import { amountOf, normalize, type SearchFilters } from '@/lib/search';
import { makeStyles, usePalette } from '@/lib/theme';
import { EMOJI } from '@/lib/typography';

import { BottomSheet } from '../BottomSheet';
import { CalendarPicker } from '../CalendarSheet';
import { Icon } from '../Icon';
import { pickDateAndroid } from '../PeriodBar';
import { TagPills } from '../TagPills';
import { Tap } from '../Tap';
import { Button, EmojiTile } from '../ui';
import type { FilterKey } from './SearchFilterBar';

export type ValueCount = { value: string; count: number };

type Props = {
  open: FilterKey | null;
  filters: SearchFilters;
  onChange: (f: SearchFilters) => void;
  onClose: () => void;
  /** operations found with the filters as they are now */
  count: number;
  /** the places and tags there are, the most used first */
  places: ValueCount[];
  tags: ValueCount[];
};

/** Lists get the sheet's full height (a search field over them); short choices take what they need. */
const TALL: FilterKey[] = ['categories', 'places', 'tags'];

export function SearchFilterSheets({ open, onClose, ...props }: Props) {
  // the last opened stays drawn while the sheet slides away
  const [shown, setShown] = useState<FilterKey | null>(open);
  if (open && open !== shown) setShown(open);
  return (
    <BottomSheet visible={open != null} onClose={onClose} height={shown && TALL.includes(shown) ? 0.88 : undefined}>
      {shown && <Body key={shown} which={shown} onClose={onClose} {...props} />}
    </BottomSheet>
  );
}

function Body({ which, filters, onChange, onClose, count, places, tags }: Omit<Props, 'open'> & { which: FilterKey }) {
  const { t } = useTranslation();
  const set = (patch: Partial<SearchFilters>) => onChange({ ...filters, ...patch });
  const show = <Button title={t('search.show', { n: count })} variant="primary" onPress={onClose} />;

  switch (which) {
    case 'period':
      return <PeriodChoice value={filters.period} onPick={(period) => set({ period })} onClose={onClose} footer={show} />;
    case 'kind':
      return (
        <View style={{ gap: 8 }}>
          <Title text={t('search.bothKinds')} />
          {([null, 'expense', 'income'] as (Kind | null)[]).map((kind) => (
            <Option
              key={kind ?? 'both'}
              label={t(kind === 'expense' ? 'summary.expenses' : kind === 'income' ? 'summary.income' : 'search.bothKinds')}
              selected={filters.kind === kind}
              // a category of the other kind would leave nothing found
              onPress={() => set({ kind, categories: [] })}
            />
          ))}
          <View style={{ height: 4 }} />
          {show}
        </View>
      );
    case 'categories':
      return (
        <CategoryChoice
          kind={filters.kind}
          chosen={filters.categories}
          onChange={(categories) => set({ categories })}
          onReset={() => set({ categories: [] })}
          footer={show}
        />
      );
    case 'places':
      return (
        <ValueChoice
          title={t('search.places')}
          options={places}
          chosen={filters.places}
          onChange={(list) => set({ places: list })}
          leading={() => (
            <View style={styles.placeTile}>
              <PlaceIcon />
            </View>
          )}
          footer={show}
        />
      );
    case 'tags':
      return (
        <ValueChoice
          title={t('search.tags')}
          options={tags}
          chosen={filters.tags}
          onChange={(list) => set({ tags: list })}
          label={(value) => <TagPills tags={[value]} medium />}
          footer={show}
        />
      );
    case 'amount':
      return <AmountChoice min={filters.min} max={filters.max} onChange={(min, max) => set({ min, max })} footer={show} />;
  }
}

function PlaceIcon() {
  const c = usePalette();
  return <Icon name="place" size={18} color={c.muted} />;
}

function Title({ text, onReset }: { text: string; onReset?: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  return (
    <View style={s.titleRow}>
      <Text style={s.title}>{text}</Text>
      {onReset && (
        <Tap onPress={onReset} hitSlop={8} scaleTo={0.95} style={s.reset} accessibilityRole="button">
          <Icon name="close" size={14} color={c.text} />
          <Text style={s.resetText}>{t('search.reset')}</Text>
        </Tap>
      )}
    </View>
  );
}

/** A choice of one: a card per option, a tick on the chosen. */
function Option({ label, sub, selected, onPress }: { label: string; sub?: string; selected: boolean; onPress: () => void }) {
  const s = useStyles();
  const c = usePalette();
  return (
    <Tap highlight onPress={onPress} style={[s.option, selected && s.optionOn]} accessibilityRole="radio" accessibilityState={{ checked: selected }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.optionText}>{label}</Text>
        {!!sub && <Text style={s.optionSub}>{sub}</Text>}
      </View>
      {selected && <Icon name="check" size={22} color={c.text} />}
    </Tap>
  );
}

function Checkbox({ on, dim }: { on: boolean; dim?: boolean }) {
  const s = useStyles();
  const c = usePalette();
  return <View style={[s.check, on && s.checkOn, dim && { opacity: 0.45 }]}>{on && <Icon name="check" size={16} color={c.onAccent} />}</View>;
}

function Field({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  return (
    <View style={s.field}>
      <Icon name="search" size={20} color={c.faint} />
      <TextInput value={value} onChangeText={onChange} placeholder={t('search.find')} placeholderTextColor={c.faint} style={s.fieldInput} returnKeyType="search" />
    </View>
  );
}

function PeriodChoice({ value, onPick, onClose, footer }: { value: SearchFilters['period']; onPick: (p: Period | null) => void; onClose: () => void; footer: ReactNode }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const [today] = useState(() => new Date());
  // iOS: the two days are picked right in this sheet; `from` is null until the first one is
  const [picking, setPicking] = useState<{ from: Date | null } | null>(null);
  const thisMonth = periodAt('month', today);
  const thisYear = periodAt('year', today);
  const presets: { label: string; period: Period | null }[] = [
    { label: t('search.allTime'), period: null },
    { label: t('search.thisMonth'), period: thisMonth },
    { label: t('search.lastMonth'), period: shiftPeriod(thisMonth, -1) },
    { label: t('search.thisYear'), period: thisYear },
    { label: t('search.lastYear'), period: shiftPeriod(thisYear, -1) },
  ];
  const key = value ? periodKey({ kind: value.kind ?? 'custom', start: value.start, end: value.end }) : null;
  const preset = presets.find((p) => (p.period ? periodKey(p.period) : null) === key);
  const custom = value && !preset ? { kind: 'custom' as const, start: value.start, end: value.end } : null;

  const pickDates = async () => {
    if (Platform.OS !== 'android') return setPicking({ from: null });
    onClose();
    const from = await pickDateAndroid(value ? parseDay(value.start) : today);
    if (!from) return;
    const to = await pickDateAndroid(from > today ? from : today);
    if (to) onPick(from <= to ? customPeriod(from, to) : customPeriod(to, from));
  };

  if (picking) {
    return (
      <CalendarPicker
        key={picking.from ? 'to' : 'from'}
        title={t(picking.from ? 'search.pickTo' : 'search.pickFrom')}
        value={picking.from ?? (value ? parseDay(value.start) : today)}
        onPick={(day) => {
          if (!picking.from) return setPicking({ from: day });
          setPicking(null);
          onPick(picking.from <= day ? customPeriod(picking.from, day) : customPeriod(day, picking.from));
        }}
      />
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Title text={t('search.period')} />
      {presets.map((p) => (
        <Option key={p.label} label={p.label} selected={preset === p} onPress={() => onPick(p.period)} />
      ))}
      <Option label={t('search.pickDates')} sub={custom ? periodLabel(custom, loc) : undefined} selected={custom != null} onPress={pickDates} />
      <View style={{ height: 4 }} />
      {footer}
    </View>
  );
}

/** Sections with their subcategories: a ticked section takes all of its own, a subcategory can be ticked alone. */
function CategoryChoice({ kind, chosen, onChange, onReset, footer }: { kind: Kind | null; chosen: number[]; onChange: (ids: number[]) => void; onReset: () => void; footer: ReactNode }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const c = usePalette();
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<number[]>(() => chosen.map((id) => cats.byId.get(id)?.parentId).filter((id): id is number => id != null));
  const q = normalize(query.trim());
  const fits = (id: number) => !q || normalize(cats.name(id)).split(/\s+/).some((w) => w.startsWith(q));

  const kinds: Kind[] = kind ? [kind] : ['expense', 'income'];
  const toggleRoot = (root: number) => {
    const kids = cats.children(root).map((k) => k.id);
    onChange(chosen.includes(root) ? chosen.filter((id) => id !== root) : [...chosen.filter((id) => !kids.includes(id)), root]);
  };
  const toggleChild = (root: number, child: number) => {
    // a subcategory of a ticked section: the section goes, its other subcategories stay ticked
    if (chosen.includes(root)) {
      const rest = cats.children(root).map((k) => k.id).filter((id) => id !== child);
      return onChange([...chosen.filter((id) => id !== root), ...rest]);
    }
    onChange(chosen.includes(child) ? chosen.filter((id) => id !== child) : [...chosen, child]);
  };

  return (
    <View style={s.tall}>
      <Title text={t('search.categories')} onReset={chosen.length ? onReset : undefined} />
      <Field value={query} onChange={setQuery} />
      <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {kinds.map((k) => {
          const roots = cats.roots(k).filter((r) => fits(r.id) || cats.children(r.id).some((kid) => fits(kid.id)));
          if (!roots.length) return null;
          return (
            <View key={k}>
              {kinds.length > 1 && <Text style={s.section}>{t(k === 'income' ? 'summary.income' : 'summary.expenses')}</Text>}
              <View style={s.card}>
                {roots.map((root, i) => {
                  const kids = cats.children(root.id).filter((kid) => !q || fits(kid.id) || fits(root.id));
                  const rootOn = chosen.includes(root.id);
                  const someKid = kids.some((kid) => chosen.includes(kid.id));
                  const isOpen = opened.includes(root.id) || (!!q && kids.some((kid) => fits(kid.id)));
                  return (
                    <View key={root.id} style={i > 0 && s.divider}>
                      <Tap highlight scaleTo={1} onPress={() => toggleRoot(root.id)} style={s.row} accessibilityRole="checkbox" accessibilityState={{ checked: rootOn }}>
                        <EmojiTile emoji={cats.icon(root.id)} colorKey={cats.colorKey(root.id)} size={32} />
                        <Text style={s.rowText} numberOfLines={1}>
                          {cats.name(root.id)}
                        </Text>
                        {kids.length > 0 && (
                          <Tap
                            onPress={() => setOpened((list) => (list.includes(root.id) ? list.filter((id) => id !== root.id) : [...list, root.id]))}
                            hitSlop={8}
                            scaleTo={0.85}
                            style={s.expand}>
                            {someKid && !isOpen && <View style={s.dot} />}
                            <Icon name={isOpen ? 'collapse' : 'expand'} size={22} color={c.muted} />
                          </Tap>
                        )}
                        <Checkbox on={rootOn} />
                      </Tap>
                      {isOpen &&
                        kids.map((kid) => {
                          const on = rootOn || chosen.includes(kid.id);
                          return (
                            <Tap key={kid.id} highlight scaleTo={1} onPress={() => toggleChild(root.id, kid.id)} style={[s.row, s.kid]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                              <Text style={s.kidEmoji}>{cats.icon(kid.id)}</Text>
                              <Text style={s.kidText} numberOfLines={1}>
                                {cats.name(kid.id)}
                              </Text>
                              <Checkbox on={on} dim={rootOn} />
                            </Tap>
                          );
                        })}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>
      {footer}
    </View>
  );
}

/** Places or tags: ticks, the most used first, a search over them. */
function ValueChoice({
  title,
  options,
  chosen,
  onChange,
  leading,
  label,
  footer,
}: {
  title: string;
  options: ValueCount[];
  chosen: string[];
  onChange: (list: string[]) => void;
  leading?: (value: string) => ReactNode;
  label?: (value: string) => ReactNode;
  footer: ReactNode;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const [query, setQuery] = useState('');
  const q = normalize(query.trim());
  // what is ticked stays on top while the sheet is open: a tick does not make rows jump
  const [firstChosen] = useState(chosen);
  const rows = useMemo(() => {
    const fit = options.filter((o) => !q || normalize(o.value).split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)));
    return [...fit.filter((o) => firstChosen.includes(o.value)), ...fit.filter((o) => !firstChosen.includes(o.value))];
  }, [options, q, firstChosen]);
  const toggle = (value: string) => onChange(chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value]);

  return (
    <View style={s.tall}>
      <Title text={title} onReset={chosen.length ? () => onChange([]) : undefined} />
      {options.length > 6 && <Field value={query} onChange={setQuery} />}
      <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {options.length === 0 ? (
          <Text style={s.none}>{t('search.none')}</Text>
        ) : (
          <View style={s.card}>
            {rows.map((o, i) => {
              const on = chosen.includes(o.value);
              return (
                <Tap key={o.value} highlight scaleTo={1} onPress={() => toggle(o.value)} style={[s.row, i > 0 && s.divider]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  {leading?.(o.value)}
                  <View style={{ flex: 1, flexDirection: 'row' }}>
                    {label ? (
                      label(o.value)
                    ) : (
                      <Text style={s.rowText} numberOfLines={1}>
                        {o.value}
                      </Text>
                    )}
                  </View>
                  <Text style={s.count}>{t('stats.visits', { count: o.count })}</Text>
                  <Checkbox on={on} />
                </Tap>
              );
            })}
          </View>
        )}
      </ScrollView>
      {footer}
    </View>
  );
}

function AmountChoice({ min, max, onChange, footer }: { min: number | null; max: number | null; onChange: (min: number | null, max: number | null) => void; footer: ReactNode }) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const asText = (v: number | null) => (v == null ? '' : formatMoney(v, { currency: false }));
  const [from, setFrom] = useState(asText(min));
  const [to, setTo] = useState(asText(max));
  const box = (label: string, value: string, setValue: (v: string) => void, apply: (v: number | null) => void) => (
    <View style={s.amountBox}>
      <Text style={s.amountLabel}>{label}</Text>
      <View style={s.amountRow}>
        <TextInput
          value={value}
          onChangeText={(text) => {
            setValue(text);
            apply(text.trim() ? amountOf(text) : null);
          }}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={c.faint}
          style={s.amountInput}
        />
        <Text style={s.amountCurrency}>₸</Text>
      </View>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <Title text={t('search.amount')} onReset={min != null || max != null ? () => (setFrom(''), setTo(''), onChange(null, null)) : undefined} />
      <View style={s.amounts}>
        {box(t('search.min'), from, setFrom, (v) => onChange(v, max))}
        {box(t('search.max'), to, setTo, (v) => onChange(min, v))}
      </View>
      <Text style={s.hint}>{t('search.amountHint')}</Text>
      {footer}
    </View>
  );
}

// a style used outside a component that has its own (the places' leading tile)
const styles = StyleSheet.create({
  placeTile: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    tall: { flex: 1, gap: 10 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
    title: { ...t.title, color: c.text },
    // a small pill, as «Очистить» over the recent searches: a word alone did not read as a button
    reset: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.surface },
    resetText: { ...t.subhead, fontWeight: '600', color: c.text },
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, overflow: 'hidden' },
    optionOn: { backgroundColor: c.surfaceAlt },
    optionText: { ...t.body, fontWeight: '600', color: c.text },
    optionSub: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    field: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12 },
    fieldInput: { ...t.body, color: c.text, flex: 1, paddingVertical: 10 },
    scroll: { flex: 1 },
    section: { ...t.footnote, fontWeight: '600', color: c.muted, marginTop: 6, marginBottom: 6, marginLeft: 4 },
    card: { backgroundColor: c.surface, borderRadius: 14, overflow: 'hidden', marginBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 52 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowText: { ...t.body, fontWeight: '500', color: c.text, flex: 1 },
    kid: { paddingLeft: 56, minHeight: 44, paddingVertical: 8 },
    kidEmoji: { fontSize: EMOJI.row },
    kidText: { ...t.callout, color: c.text, flex: 1 },
    expand: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.text },
    count: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    check: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, borderColor: c.faint, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: c.accent, borderColor: c.accent },
    none: { ...t.body, color: c.muted, paddingVertical: 12 },
    amounts: { flexDirection: 'row', gap: 10 },
    amountBox: { flex: 1, backgroundColor: c.surface, borderRadius: 14, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
    amountLabel: { ...t.footnote, color: c.muted },
    amountRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    amountInput: { ...t.title, color: c.text, flex: 1, paddingVertical: 4, fontVariant: ['tabular-nums'] },
    amountCurrency: { ...t.title, color: c.muted },
    hint: { ...t.footnote, color: c.muted, paddingHorizontal: 4 },
  }),
);

