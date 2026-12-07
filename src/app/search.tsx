// Search over the whole history (ROADMAP wave 8, DECISIONS «Поиск»): a field, filter chips, what the text could
// be (a category, place or tag becomes a filter, a product opens its page), and the results by day as on the
// main list — each with what was found in it, so «молоко» in a receipt is the milk, not the receipt.
import { router } from 'expo-router';
import { type ComponentRef, useDeferredValue, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayHeader } from '@/components/DayHeader';
import { Icon, type IconName } from '@/components/Icon';
import { CARD_BORDER, CONTENT_INSET, LIST_INSET, ROW_PADDING } from '@/components/listLayout';
import { ReceiptTile, GroupTile } from '@/components/ReceiptIcon';
import { SearchFilterBar, type FilterKey } from '@/components/search/SearchFilterBar';
import { SearchFilterSheets, type ValueCount } from '@/components/search/SearchFilterSheets';
import { TagPills } from '@/components/TagPills';
import { Tap } from '@/components/Tap';
import { TxRow, useRowStyles } from '@/components/TxRow';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { itemSumsOf, transactionsByIds, useSearchIndex, useSearchVersion } from '@/db/search';
import { useAfterFirstFrame } from '@/hooks/useAfterFirstFrame';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDay } from '@/lib/dates';
import { buildSections, type Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { openSlice } from '@/lib/openSlice';
import { periodLabel } from '@/lib/period';
import {
  type FoundOperation,
  hasFilters,
  highlights,
  NO_FILTERS,
  search,
  type SearchFilters,
  type SearchRow,
  sortOperations,
  type Suggestion,
  suggest,
} from '@/lib/search';
import { getSettings, updateSettings, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

/** Found lines shown under an operation; the rest is «and N more». */
const LINES = 2;
const RECENT = 8;

type ListItem =
  | { kind: 'header'; key: string; day: string; expense: number; income: number }
  | { kind: 'card'; key: string; ops: FoundOperation[]; withDate: boolean };

export default function SearchScreen() {
  const { t } = useTranslation();
  const loc = useLocale();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const [sort, setSort] = useState<'date' | 'sum'>('date');
  const [sheet, setSheet] = useState<FilterKey | null>(null);
  const { recentSearches } = useSettings();

  // the screen and its keyboard come first; the history is read a frame later
  const ready = useAfterFirstFrame();
  const index = useSearchIndex(ready);
  const version = useSearchVersion();
  // typing stays quick: the results follow the text in a render that may be interrupted
  const q = useDeferredValue(query.trim());
  const active = q.length > 0 || hasFilters(filters);

  // a chosen section takes its subcategories (archived ones too: history still points at them)
  const expanded = useMemo(
    () => ({ ...filters, categories: filters.categories.flatMap((id) => [id, ...cats.allChildren(id).map((k) => k.id)]) }),
    [filters, cats],
  );
  // one letter finds hundreds of operations, and drawing them all held the screen for seconds (Артём, 2026-12-07):
  // operations are looked for from two characters, one letter offers only the suggestions (categories, places)
  const textQ = q.length >= 2 ? q : '';
  const searching = textQ.length > 0 || hasFilters(filters);
  const result = useMemo(() => (index && searching ? search(index, textQ, expanded) : null), [index, searching, textQ, expanded]);
  // the deferred results are behind the text: a spinner in the field says they are coming (it spins natively)
  const pending = ready && (index == null || query.trim() !== q);
  const ops = useMemo(() => (result ? sortOperations(result.operations, sort) : []), [result, sort]);
  const suggestions = useMemo(() => (index && q ? suggest(index, q, (id) => cats.fullName(id), expanded) : []), [index, q, cats, expanded]);

  // the found operations drawn as on the main list: their title, category line, tile
  const rows = useMemo(() => {
    const ids = ops.map((op) => op.transactionId);
    const built = buildSections(transactionsByIds(ids), itemSumsOf(ids), cats, t('list.receipt'));
    return new Map(built.sections.flatMap((day) => day.data).map((row) => [row.id, row]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version: the operations themselves may have changed
  }, [ops, cats, t, version]);

  const items = useMemo((): { items: ListItem[]; sticky: number[] } => {
    if (!ops.length) return { items: [], sticky: [] };
    if (sort === 'sum') return { items: [{ kind: 'card', key: 'all', ops, withDate: true }], sticky: [] };
    // newest first: a day's operations are next to each other
    const days: { day: string; ops: FoundOperation[]; expense: number; income: number }[] = [];
    for (const op of ops) {
      const d = op.occurredAt.slice(0, 10);
      if (days.at(-1)?.day !== d) days.push({ day: d, ops: [], expense: 0, income: 0 });
      const day = days.at(-1)!;
      day.ops.push(op);
      if (op.kind === 'income') day.income += op.sum;
      else day.expense += op.sum;
    }
    const out: ListItem[] = [];
    const sticky: number[] = [];
    for (const day of days) {
      sticky.push(out.length);
      out.push({ kind: 'header', key: `h${day.day}`, day: day.day, expense: day.expense, income: day.income });
      out.push({ kind: 'card', key: `c${day.day}`, ops: day.ops, withDate: false });
    }
    return { items: out, sticky };
  }, [ops, sort]);

  // the places and tags there are, for their filters: by how many operations have them
  const options = useMemo(() => {
    const places = new Map<string, Set<number>>();
    const tags = new Map<string, Set<number>>();
    for (const r of index?.rows ?? []) {
      if (r.storeName) places.set(r.storeName, (places.get(r.storeName) ?? new Set()).add(r.transactionId));
      for (const tag of r.tags ?? []) tags.set(tag, (tags.get(tag) ?? new Set()).add(r.transactionId));
    }
    const list = (m: Map<string, Set<number>>): ValueCount[] => [...m].map(([value, set]) => ({ value, count: set.size })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    return { places: list(places), tags: list(tags) };
  }, [index]);

  const remember = () => {
    const text = query.trim();
    if (!text && !hasFilters(filters)) return;
    const entry = { query: text, filters };
    const key = JSON.stringify(entry);
    updateSettings({ recentSearches: [entry, ...getSettings().recentSearches.filter((r) => JSON.stringify(r) !== key)].slice(0, RECENT) });
  };

  const pick = (sg: Suggestion) => {
    if (sg.kind === 'product') {
      remember();
      return openSlice({ by: 'product', value: sg.key }, { title: sg.name });
    }
    // the words became a filter: the field is free for the next ones
    setQuery('');
    if (sg.kind === 'category') setFilters((f) => ({ ...f, categories: [...f.categories, sg.id] }));
    if (sg.kind === 'place') setFilters((f) => ({ ...f, places: [...f.places, sg.value] }));
    if (sg.kind === 'tag') setFilters((f) => ({ ...f, tags: [...f.tags, sg.value] }));
  };

  const header = (
    <View>
      {suggestions.length > 0 && (
        <Card style={s.suggestions}>
          {suggestions.map((sg, i) => (
            <SuggestionRow key={`${sg.kind}${'id' in sg ? sg.id : 'key' in sg ? sg.key : sg.value}`} sg={sg} query={q} divider={i > 0} onPress={() => pick(sg)} />
          ))}
        </Card>
      )}
      {result && ops.length > 0 && (
        <View style={s.summary}>
          {/* the count and the sort on one line, the sums below on all the width: two big sums ran under the sort */}
          <View style={s.summaryTop}>
            <Text style={s.summaryCount}>{t('search.found', { count: ops.length })}</Text>
            {ops.length > 1 && (
              <Tap onPress={() => setSort((v) => (v === 'date' ? 'sum' : 'date'))} hitSlop={8} scaleTo={0.95} style={s.sort} accessibilityRole="button">
                <Icon name="sort" size={18} color={c.muted} />
                <Text style={s.sortText}>{t(sort === 'date' ? 'search.sortDate' : 'search.sortSum')}</Text>
              </Tap>
            )}
          </View>
          <View style={s.summarySums}>
              {(result.expense !== 0 || result.income === 0) && <Text style={[s.summarySum, { color: result.expense < 0 ? c.income : c.text }]}>{formatMoney(Math.abs(result.expense))}</Text>}
              {result.income !== 0 && <Text style={[s.summarySum, { color: c.income }]}>{formatMoney(result.income, { sign: true })}</Text>}
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={[s.screen, { paddingTop: Platform.OS === 'ios' ? 8 : insets.top }]}>
      <View style={s.top}>
        <IconButton icon="chevronLeft" color={c.text} onPress={() => router.back()} label={t('common.back')} />
        <View style={s.field}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput
            ref={input}
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder={t('search.placeholder')}
            placeholderTextColor={c.faint}
            style={s.input}
            returnKeyType="search"
            onSubmitEditing={remember}
            autoCorrect={false}
            selectionColor={c.text}
          />
          {pending && query.trim().length > 0 && <ActivityIndicator size="small" color={c.muted} />}
          {query.length > 0 && (
            <Tap
              onPress={() => {
                setQuery('');
                input.current?.focus();
              }}
              hitSlop={10}
              scaleTo={0.85}
              accessibilityLabel={t('search.clear')}
              style={s.clear}>
              <Icon name="close" size={16} color={c.bg} />
            </Tap>
          )}
        </View>
      </View>

      <SearchFilterBar filters={filters} onOpen={setSheet} onReset={() => setFilters(NO_FILTERS)} />

      {!active ? (
        <Recent
          list={recentSearches}
          onPick={(r) => {
            setQuery(r.query);
            setFilters(r.filters);
          }}
        />
      ) : (
        <FlatList
          data={items.items}
          keyExtractor={(item) => item.key}
          stickyHeaderIndices={items.sticky.map((i) => i + 1)}
          removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 40 }]}
          ListHeaderComponent={header}
          ListEmptyComponent={
            result && !suggestions.length ? (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>{t('search.nothing')}</Text>
                {hasFilters(filters) && <Button title={t('search.resetFilters')} onPress={() => setFilters(NO_FILTERS)} style={s.emptyButton} />}
              </View>
            ) : undefined
          }
          initialNumToRender={8}
          maxToRenderPerBatch={10}
          windowSize={11}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <DayHeader day={item.day} expense={item.expense} income={item.income} />
            ) : (
              <View style={s.card}>
                {item.ops.map((op) => {
                  const row = rows.get(op.transactionId);
                  return row ? (
                    <FoundRow
                      key={op.transactionId}
                      op={op}
                      row={row}
                      query={q}
                      withDate={item.withDate}
                      loc={loc}
                      onOpen={() => {
                        remember();
                        openScreen(row.source === 'group' ? `/group/${row.id}` : `/transaction/${row.id}`);
                      }}
                      onItem={(line) => {
                        remember();
                        openSlice({ by: 'product', value: line.ntin ?? line.nameRaw ?? line.name }, { title: line.name });
                      }}
                    />
                  ) : null;
                })}
              </View>
            )
          }
        />
      )}

      <SearchFilterSheets open={sheet} filters={filters} onChange={setFilters} onClose={() => setSheet(null)} count={ops.length} places={options.places} tags={options.tags} />
    </View>
  );
}

/** An operation as on the main list, its amount what was found in it, and the found lines of a receipt under it. */
function FoundRow({ op, row, query, withDate, loc, onOpen, onItem }: { op: FoundOperation; row: Row; query: string; withDate: boolean; loc: string; onOpen: () => void; onItem: (line: SearchRow) => void }) {
  const { t } = useTranslation();
  const r = useRowStyles();
  const s = useStyles();
  const c = usePalette();
  const money = op.kind === 'income' ? op.sum : -op.sum;
  const lines = op.byItem && row.source === 'qr' ? op.items : [];
  return (
    <View>
      <TxRow
        s={r}
        onPress={onOpen}
        tile={row.source === 'group' ? <GroupTile /> : row.source === 'qr' ? <ReceiptTile colorKey={row.colorKey} /> : <EmojiTile emoji={row.icon} colorKey={row.colorKey} />}
        title={row.title}
        subtitle={[withDate ? formatDay(row.occurredAt, loc) : null, row.subtitle].filter(Boolean).join(' · ')}
        tags={row.tags}
        amount={formatMoney(money, { sign: op.kind === 'income' || op.sum < 0 })}
        amountColor={op.kind === 'income' || op.sum < 0 ? c.income : c.expense}
      />
      {lines.length > 0 && (
        <View style={s.lines}>
          {lines.slice(0, LINES).map((line) => (
            <Tap key={line.itemId} highlight scaleTo={1} onPress={() => onItem(line)} style={s.line}>
              <Marked text={line.name} query={query} style={s.lineText} strong={s.lineStrong} />
              <Text style={s.lineSum}>{formatMoney(line.sum)}</Text>
            </Tap>
          ))}
          {lines.length > LINES && (
            <Tap highlight scaleTo={1} onPress={onOpen} style={s.line}>
              <Text style={s.lineMore}>{t('search.moreItems', { n: lines.length - LINES })}</Text>
            </Tap>
          )}
        </View>
      )}
    </View>
  );
}

/** A name with the query's words drawn stronger. */
function Marked({ text, query, style, strong }: { text: string; query: string; style: object; strong: object }) {
  const marks = highlights(text, query);
  const parts: { text: string; on: boolean }[] = [];
  let at = 0;
  for (const [from, to] of marks) {
    if (from > at) parts.push({ text: text.slice(at, from), on: false });
    parts.push({ text: text.slice(from, to), on: true });
    at = to;
  }
  if (at < text.length) parts.push({ text: text.slice(at), on: false });
  return (
    <Text style={style} numberOfLines={1}>
      {parts.map((p, i) => (
        <Text key={i} style={p.on ? strong : undefined}>
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

function SuggestionRow({ sg, query, divider, onPress }: { sg: Suggestion; query: string; divider: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const c = usePalette();
  const tile = (icon: IconName) => (
    <View style={s.sugTile}>
      <Icon name={icon} size={20} color={c.muted} />
    </View>
  );
  const name = sg.kind === 'category' ? cats.fullName(sg.id) : sg.kind === 'product' ? sg.name : sg.value;
  return (
    <Tap highlight scaleTo={1} onPress={onPress} style={[s.sugRow, divider && s.divider]}>
      {sg.kind === 'category' ? (
        <EmojiTile emoji={cats.icon(sg.id)} colorKey={cats.colorKey(sg.id)} size={36} />
      ) : sg.kind === 'product' ? (
        <EmojiTile emoji={cats.icon(sg.categoryId)} colorKey={cats.colorKey(sg.categoryId)} size={36} />
      ) : sg.kind === 'place' ? (
        tile('place')
      ) : (
        tile('tag')
      )}
      <View style={{ flex: 1 }}>
        {sg.kind === 'tag' ? (
          <View style={{ flexDirection: 'row' }}>
            <TagPills tags={[sg.value]} medium />
          </View>
        ) : (
          <Marked text={name} query={query} style={s.sugName} strong={s.sugStrong} />
        )}
        <Text style={s.sugKind}>{t(sg.kind === 'category' ? 'search.sugCategory' : sg.kind === 'place' ? 'search.sugPlace' : sg.kind === 'tag' ? 'search.sugTag' : 'search.sugProduct')}</Text>
      </View>
      <Icon name={sg.kind === 'product' ? 'chevronRight' : 'add'} size={20} color={c.faint} />
    </Tap>
  );
}

/** Before anything is typed: the last searches, or what the search can find. */
function Recent({ list, onPick }: { list: { query: string; filters: SearchFilters }[]; onPick: (r: { query: string; filters: SearchFilters }) => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const s = useStyles();
  const c = usePalette();
  if (!list.length) {
    return (
      <View style={s.intro}>
        <Icon name="search" size={40} color={c.faint} />
        <Text style={s.emptyTitle}>{t('search.emptyTitle')}</Text>
        <Text style={s.introHint}>{t('search.emptyHint')}</Text>
      </View>
    );
  }
  // what a search was: its text, then its filters in short
  const describe = (f: SearchFilters) =>
    [
      f.period ? periodLabel({ kind: f.period.kind ?? 'custom', start: f.period.start, end: f.period.end }, loc) : null,
      f.kind ? t(f.kind === 'income' ? 'summary.income' : 'summary.expenses') : null,
      ...f.categories.map((id) => `${cats.icon(id)} ${cats.name(id)}`),
      ...f.places,
      ...f.tags.map((tag) => `#${tag}`),
      f.min != null ? t('search.amountFrom', { v: formatMoney(f.min) }) : null,
      f.max != null ? t('search.amountTo', { v: formatMoney(f.max) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const remove = (i: number) => updateSettings({ recentSearches: getSettings().recentSearches.filter((_, j) => j !== i) });
  return (
    <View style={s.recent}>
      <View style={s.recentHead}>
        <Text style={s.recentTitle}>{t('search.recent')}</Text>
        <Tap onPress={() => updateSettings({ recentSearches: [] })} hitSlop={8} scaleTo={0.95} style={s.pillButton} accessibilityRole="button">
          <Icon name="close" size={14} color={c.text} />
          <Text style={s.pillButtonText}>{t('search.clearRecent')}</Text>
        </Tap>
      </View>
      <Card style={s.recentCard}>
        {list.map((r, i) => {
          const sub = describe(r.filters);
          return (
            <Tap key={i} highlight scaleTo={1} onPress={() => onPick(r)} style={[s.recentRow, i > 0 && s.divider]}>
              <Icon name="history" size={20} color={c.muted} />
              <View style={{ flex: 1 }}>
                <Text style={s.recentText} numberOfLines={1}>
                  {r.query || sub}
                </Text>
                {!!r.query && !!sub && (
                  <Text style={s.recentSub} numberOfLines={1}>
                    {sub}
                  </Text>
                )}
              </View>
              <IconButton icon="close" size={18} color={c.faint} onPress={() => remove(i)} label={t('search.removeRecent')} />
            </Tap>
          );
        })}
      </Card>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    top: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: LIST_INSET, paddingTop: 4 },
    field: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 48,
      paddingLeft: 14,
      paddingRight: 10,
      borderRadius: 16,
      backgroundColor: c.surface,
    },
    input: { ...t.body, color: c.text, flex: 1, paddingVertical: 0 },
    clear: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.muted, alignItems: 'center', justifyContent: 'center' },
    list: { paddingTop: 4 },
    suggestions: { marginHorizontal: LIST_INSET, marginTop: 4, marginBottom: 8, padding: 0, overflow: 'hidden' },
    sugRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: ROW_PADDING, paddingVertical: 10 },
    sugTile: { width: 36, height: 36, borderRadius: 11, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    sugName: { ...t.body, color: c.muted },
    sugStrong: { color: c.text, fontWeight: '600' },
    sugKind: { ...t.caption, color: c.muted, marginTop: 1 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    summary: { paddingHorizontal: CONTENT_INSET, paddingTop: 8, paddingBottom: 4 },
    summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    summaryCount: { ...t.footnote, color: c.muted },
    summarySums: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, marginTop: 2 },
    summarySum: { ...t.title, fontVariant: ['tabular-nums'] },
    sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
    sortText: { ...t.footnote, fontWeight: '500', color: c.muted },
    // the day cards of the main list
    card: { marginHorizontal: LIST_INSET, marginBottom: 8, borderRadius: 14, borderWidth: CARD_BORDER, borderColor: c.border, overflow: 'hidden', paddingVertical: 4 },
    // found lines start on the column of the row's title
    lines: { marginTop: -4, paddingBottom: 6 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: ROW_PADDING + 40 + 12, paddingRight: ROW_PADDING, paddingVertical: 4 },
    lineText: { ...t.footnote, color: c.muted, flex: 1 },
    lineStrong: { color: c.text, fontWeight: '600' },
    lineSum: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    lineMore: { ...t.footnote, color: c.muted },
    empty: { alignItems: 'center', marginTop: 64, paddingHorizontal: 40, gap: 16 },
    emptyTitle: { ...t.headline, color: c.text, textAlign: 'center' },
    emptyButton: { alignSelf: 'center' },
    intro: { alignItems: 'center', marginTop: 72, paddingHorizontal: 40, gap: 8 },
    introHint: { ...t.subhead, color: c.muted, textAlign: 'center' },
    recent: { paddingTop: 8 },
    recentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: CONTENT_INSET, paddingBottom: 8 },
    recentTitle: { ...t.footnote, fontWeight: '600', color: c.muted },
    // a small pill like the filter chips: a word alone at the edge did not read as a button (Artyom)
    pillButton: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.surface },
    pillButtonText: { ...t.footnote, fontWeight: '600', color: c.text },
    recentCard: { marginHorizontal: LIST_INSET, padding: 0, overflow: 'hidden' },
    recentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: ROW_PADDING, paddingRight: 4, paddingVertical: 6, minHeight: 52 },
    recentText: { ...t.body, color: c.text },
    recentSub: { ...t.caption, color: c.muted, marginTop: 1 },
  }),
);
