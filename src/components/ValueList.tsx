import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { ValueUse } from '@/db/repo';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { TextDialog } from './TextDialog';
import { Button, Card, IconButton } from './ui';

const replaced = (list: string[], from: string, to: string) => [...new Set(list.map((x) => (x === from ? to : x)))];

/**
 * Short values the app suggests (tags, places): add, rename by a tap, delete with a minus and a confirmation.
 * What no operation has yet lives in `saved`: the rest comes from the operations themselves.
 */
export function ValueList({
  uses,
  saved,
  onSaved,
  normalize,
  rename,
  remove,
  texts,
  colors,
  children,
}: {
  uses: ValueUse[];
  saved: string[];
  onSaved: (list: string[]) => void;
  normalize: (raw: string) => string;
  rename: (from: string, to: string) => void;
  remove: (value: string) => void;
  texts: { add: string; name: string; empty: string; deleteHint: string; footer?: string };
  /** values can have a color: how to show it, the palette keys to pick from (null is back to the default), and the pick */
  children?: ReactNode;
  colors?: { of: (value: string) => string; choices: string[]; pick: (value: string, key: string | null) => void; title: string };
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [coloring, setColoring] = useState<string | null>(null);

  const rows = useMemo(() => {
    const used = new Set(uses.map((u) => u.value));
    return [...uses, ...saved.filter((value) => !used.has(value)).map((value) => ({ value, count: 0, locked: false }))].sort(
      (a, b) => b.count - a.count || a.value.localeCompare(b.value),
    );
  }, [uses, saved]);

  const add = (raw: string) => {
    const value = normalize(raw);
    if (value && !rows.some((row) => row.value === value)) onSaved([...saved, value]);
  };
  const applyRename = (from: string, raw: string) => {
    const to = normalize(raw);
    if (!to || to === from) return;
    rename(from, to);
    onSaved(replaced(saved, from, to));
  };
  const applyDelete = (value: string) => {
    remove(value);
    onSaved(saved.filter((x) => x !== value));
    setConfirming(null);
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      {rows.length === 0 ? (
        <Text style={s.hint}>{texts.empty}</Text>
      ) : (
        <Card style={s.list}>
          {rows.map((row, i) => (
            <View key={row.value}>
            <Tap highlight scaleTo={1} onPress={() => setRenaming(row.value)} style={[s.row, i > 0 && s.divider]}>
              {row.locked ? (
                <View style={s.lockedGap} />
              ) : confirming === row.value ? (
                <IconButton icon="close" size={20} color={c.muted} onPress={() => setConfirming(null)} label={t('common.cancel')} />
              ) : (
                <IconButton icon="remove" size={22} color={c.danger} onPress={() => setConfirming(row.value)} label={t('common.delete')} />
              )}
              <View style={[s.pill, colors && { borderColor: colors.of(row.value) }]}>
                <Text style={[s.pillText, colors && { color: colors.of(row.value) }]} numberOfLines={1}>
                  {row.value}
                </Text>
              </View>
              <Text style={s.count}>{row.count}</Text>
              {colors && confirming !== row.value && (
                <Tap onPress={() => setColoring(coloring === row.value ? null : row.value)} hitSlop={8} scaleTo={0.85} accessibilityLabel={colors.title} style={[s.colorDot, { backgroundColor: colors.of(row.value) }]} />
              )}
              {confirming === row.value ? (
                <Button title={t('common.delete')} variant="danger" style={s.delete} onPress={() => applyDelete(row.value)} />
              ) : (
                <View style={s.edit}>
                  <Icon name="edit" size={18} color={c.faint} />
                </View>
              )}
            </Tap>
            {colors && coloring === row.value && (
              <View style={s.swatches}>
                {/* the first is the default look: no color of its own */}
                {[null, ...colors.choices].map((key) => (
                  <Tap
                    key={key ?? 'default'}
                    onPress={() => {
                      colors.pick(row.value, key);
                      setColoring(null);
                    }}
                    scaleTo={0.85}
                    style={s.swatchRing}>
                    <View style={[s.swatch, { backgroundColor: key ? categoryColor(c, key).color : c.accent }]} />
                  </Tap>
                ))}
              </View>
            )}
            </View>
          ))}
        </Card>
      )}
      {confirming && <Text style={s.hint}>{texts.deleteHint}</Text>}
      <Button title={texts.add} icon="add" onPress={() => setAdding(true)} />
      {texts.footer && <Text style={s.hint}>{texts.footer}</Text>}
      {children}

      {adding && <TextDialog title={texts.add} onSave={add} onClose={() => setAdding(false)} />}
      {renaming != null && (
        <TextDialog title={texts.name} initial={renaming} onSave={(value) => applyRename(renaming, value)} onClose={() => setRenaming(null)} />
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingLeft: 4, paddingRight: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    lockedGap: { width: 12 },
    pill: { borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, flexShrink: 1 },
    pillText: { ...t.callout, color: c.accent },
    count: { ...t.footnote, color: c.muted, marginRight: 'auto', fontVariant: ['tabular-nums'] },
    edit: { paddingLeft: 8 },
    colorDot: { width: 20, height: 20, borderRadius: 10, marginLeft: 8 },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingBottom: 10 },
    swatchRing: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 28, height: 28, borderRadius: 14 },
    delete: { paddingVertical: 6, paddingHorizontal: 12 },
    hint: { ...t.footnote, color: c.muted, paddingHorizontal: 4 },
  }),
);
