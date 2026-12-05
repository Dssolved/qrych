// What happens to a category's purchases and types when it is deleted or archived (wave 10, docs/CATEGORIES.md
// rule 2: a lost address is the section, then «Другое»; said at the moment it happens).
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { ProductType } from '@/lib/productTypes';
import { makeStyles, usePalette } from '@/lib/theme';

import { CategoryChip } from './CategoryChip';
import { Tap } from './Tap';

export type DeleteMode = 'move' | 'keep' | 'delete';

/** The three answers for the purchases of a deleted category: move them, keep them in history, delete them. */
export function DeleteChoice({
  mode,
  target,
  operations,
  onMode,
  onPickTarget,
}: {
  mode: DeleteMode;
  target: number | null;
  operations: number;
  onMode: (mode: DeleteMode) => void;
  /** «Перенести в…» without a category yet, or tapped again: choose where */
  onPickTarget: () => void;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  return (
    <View style={{ gap: 8 }}>
      <Choice on={mode === 'move'} onPress={() => (mode === 'move' || target == null ? onPickTarget() : onMode('move'))} title={t('categories.deleteMove')}>
        {target != null ? (
          <View style={s.inline}>
            <CategoryChip id={target} />
            {mode === 'move' && <Text style={s.link}>{t('categories.deleteMoveOther')}</Text>}
          </View>
        ) : (
          <Text style={s.hint}>{t('categories.deleteMovePick')}</Text>
        )}
        <Text style={s.hint}>{t('categories.deleteMoveHint')}</Text>
      </Choice>
      <Choice on={mode === 'keep'} onPress={() => onMode('keep')} title={t('categories.deleteKeep')}>
        <Text style={s.hint}>{t('categories.deleteOperationsOff')}</Text>
      </Choice>
      <Choice on={mode === 'delete'} danger onPress={() => onMode('delete')} title={t('categories.deleteWith', { n: operations })}>
        <Text style={s.hint}>{t('categories.deleteOperationsOn')}</Text>
      </Choice>
    </View>
  );
}

/** One answer of a radio list in a sheet: a title and what it means under it. */
export function Choice({ on, danger = false, title, onPress, children }: { on: boolean; danger?: boolean; title: string; onPress: () => void; children: ReactNode }) {
  const s = useStyles();
  const c = usePalette();
  return (
    <Tap highlight onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.choice, on && { borderColor: danger ? c.danger : c.text }]}>
      <View style={[s.radio, on && { borderColor: danger ? c.danger : c.text }]}>{on && <View style={[s.dot, { backgroundColor: danger ? c.danger : c.text }]} />}</View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={[s.title, on && danger && { color: c.danger }]}>{title}</Text>
        {children}
      </View>
    </Tap>
  );
}

/**
 * Where the types that went into the category go now: «Пиво, Вино и сидр пойдут в [Продукты]», one line per
 * place; with `into`, all of them follow the moved purchases there.
 */
export function TypesGo({ leaving, into }: { leaving: { type: ProductType; to: number | null }[]; into?: number | null }) {
  const { t } = useTranslation();
  const s = useStyles();
  if (!leaving.length) return null;
  const names = (list: { type: ProductType }[]) => list.map((x) => t(`ptype.${x.type}`)).join(', ');
  if (into != null) {
    return (
      <View style={s.inline}>
        <Text style={s.hint}>{t('categories.typesGoTo', { types: names(leaving) })}</Text>
        <CategoryChip id={into} />
      </View>
    );
  }
  const byPlace = new Map<number | null, { type: ProductType }[]>();
  for (const x of leaving) byPlace.set(x.to, [...(byPlace.get(x.to) ?? []), x]);
  return (
    <View style={{ gap: 6 }}>
      {[...byPlace].map(([to, list]) =>
        to != null ? (
          <View key={to} style={s.inline}>
            <Text style={s.hint}>{t('categories.typesGoTo', { types: names(list) })}</Text>
            <CategoryChip id={to} />
          </View>
        ) : (
          <Text key="none" style={s.hint}>
            {t('categories.typesGoNowhere', { types: names(list) })}
          </Text>
        ),
      )}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    choice: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1.5, borderColor: 'transparent' },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.faint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    hint: { ...t.footnote, color: c.muted },
    link: { ...t.footnote, color: c.muted, textDecorationLine: 'underline' },
    inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  }),
);
