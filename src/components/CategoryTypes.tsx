// «Попадает сюда само» on a category's screen (wave 10, docs/CATEGORIES.md): the product types this category
// is the address of — by the template or by the person's rule — and how to add, take away or move one.
// Only what the app placed moves; what the person placed by hand stays (rule 3).
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, SlideInDown } from 'react-native-reanimated';

import { categoryTypes, clearTypeCategory, countTypeClearMoves, countTypeMoves, setTypeCategory, typeCategoryId } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { PRODUCT_TYPES, type ProductType } from '@/lib/productTypes';
import { similarTypes } from '@/lib/typeMatch';
import { makeStyles, usePalette } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { CategoryChip } from './CategoryChip';
import { CategoryPicker } from './CategoryPicker';
import { ConfirmSheet, SHEET_CLOSE_MS } from './ConfirmSheet';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { TypeGroups } from './TypePicker';
import { Button, Card } from './ui';

type Row = ReturnType<typeof categoryTypes>[number];

/**
 * Chips of the types, a count of purchases beside each; the person's own choices outlined, «＋» last
 * (look B of three, chosen by Artyom 2026-12-04).
 */
export function CategoryTypes({
  categoryId,
  askFirst = false,
  hideWhenEmpty = false,
}: {
  categoryId: number;
  /** right after the category was created */
  askFirst?: boolean;
  /** a section whose types all go to its subcategories: no block while it has none of its own */
  hideWhenEmpty?: boolean;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const rows = useDbQuery(() => categoryTypes(categoryId), ['items', 'categories', 'category_rules', 'products'], categoryId);
  const [info, setInfo] = useState<ProductType | null>(null);
  const [adding, setAdding] = useState(false);
  // right after the category was created: «Что сюда класть?», can be skipped
  const [asking, setAsking] = useState(askFirst);
  const [moving, setMoving] = useState<ProductType | null>(null);
  const [moveTo, setMoveTo] = useState<{ type: ProductType; categoryId: number } | null>(null);

  // one sheet at a time: the next opens once the last has gone (iOS drops a modal presented over a closing one)
  const after = (fn: () => void) => setTimeout(fn, SHEET_CLOSE_MS);
  const infoRow = rows.find((r) => r.type === info);

  return (
    <>
      {!(hideWhenEmpty && rows.length === 0) && (
        <>
          <Text style={s.section}>{t('categories.types')}</Text>
          <Card style={s.chipsCard}>
            <View style={s.chips}>
              {rows.map((r) => (
                <Tap key={r.type} onPress={() => setInfo(r.type)} accessibilityRole="button" style={[s.chip, r.byRule && s.chipOwn]}>
                  <Text style={s.chipText}>{t(`ptype.${r.type}`)}</Text>
                  {r.purchases > 0 && <Text style={s.chipCount}>{r.purchases}</Text>}
                </Tap>
              ))}
              <Tap onPress={() => setAdding(true)} accessibilityRole="button" accessibilityLabel={t('categories.typesAdd')} style={[s.chip, s.chipAdd]}>
                <Icon name="add" size={16} color={c.muted} />
                {rows.length === 0 && <Text style={s.chipText}>{t('categories.typesAdd')}</Text>}
              </Tap>
            </View>
          </Card>
        </>
      )}
      <BottomSheet visible={!!infoRow} onClose={() => setInfo(null)}>
        {infoRow && (
          <TypeInfo
            row={infoRow}
            categoryId={categoryId}
            onRemove={() => {
              clearTypeCategory(infoRow.type);
              setInfo(null);
            }}
            onMove={() => {
              const type = infoRow.type;
              setInfo(null);
              after(() => setMoving(type));
            }}
          />
        )}
      </BottomSheet>

      <ChooseSheet visible={asking} categoryId={categoryId} onClose={() => setAsking(false)} />

      <AddSheet
        visible={adding}
        categoryId={categoryId}
        here={new Set(rows.map((r) => r.type))}
        onClose={() => setAdding(false)}
      />

      <CategoryPicker
        visible={moving != null}
        kind="expense"
        title={moving ? t('categories.typeMoveQuestion', { type: t(`ptype.${moving}`) }) : undefined}
        selectedId={categoryId}
        onClose={() => setMoving(null)}
        onPick={(target) => {
          const type = moving!;
          setMoving(null);
          if (target !== categoryId) after(() => setMoveTo({ type, categoryId: target }));
        }}
      />

      <ConfirmSheet
        visible={moveTo != null}
        title={moveTo ? t('categories.typeMoveQuestion', { type: t(`ptype.${moveTo.type}`) }) : ''}
        lines={[]}
        confirm={t('categories.typeYes')}
        onClose={() => setMoveTo(null)}
        onConfirm={() => {
          if (moveTo) setTypeCategory(moveTo.type, moveTo.categoryId);
          setMoveTo(null);
        }}>
        {moveTo && <MoveWhat type={moveTo.type} into={moveTo.categoryId} label={t('categories.typeMoveInto')} />}
      </ConfirmSheet>
    </>
  );
}

/** A type on its own: where it goes, and «Убрать» (a rule only) or «Перенести в…». */
function TypeInfo({ row, categoryId, onRemove, onMove }: { row: Row; categoryId: number; onRemove: () => void; onMove: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const back = row.byRule && row.template !== categoryId ? countTypeClearMoves(row.type) : 0;
  return (
    <View style={s.body}>
      <View style={{ gap: 6 }}>
        <Text style={s.sheetTitle}>{t(`ptype.${row.type}`)}</Text>
        <Text style={s.muted}>
          {[row.purchases > 0 ? t('categories.typePurchases', { count: row.purchases }) : null, t(row.byRule ? 'categories.typeByRule' : 'categories.typeByTemplate')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      {row.byRule && row.template !== categoryId && (
        <Option title={t('categories.typeRemove')} onPress={onRemove}>
          <View style={s.inline}>
            <Text style={s.muted}>{t('categories.typeRemoveInto')}</Text>
            <CategoryChip id={row.template} />
          </View>
          {back > 0 && <Text style={s.count}>{t('categories.typeBack', { count: back })}</Text>}
        </Option>
      )}
      <Option title={t('categories.typeMove')} onPress={onMove}>
        <Text style={s.muted}>{t('categories.typeMoveHint')}</Text>
      </Option>
    </View>
  );
}

/** «＋ Добавить»: every type in groups, the ones here checked; a pick asks first, in the same sheet. */
function AddSheet({ visible, categoryId, here, onClose }: { visible: boolean; categoryId: number; here: Set<ProductType>; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const [asking, setAsking] = useState<ProductType | null>(null);
  const close = () => {
    setAsking(null);
    onClose();
  };
  return (
    <BottomSheet visible={visible} onClose={close} height={0.85} title={<Text style={s.sheetTitle}>{t('categories.typesAdd')}</Text>}>
      <View style={{ flex: 1 }}>
        <TypeGroups isOn={(type) => here.has(type)} onPick={(type) => (here.has(type) ? undefined : setAsking(type))} />
        {asking && (
          <Animated.View entering={SlideInDown.duration(220)} exiting={FadeOut.duration(150)} style={s.confirm}>
            <Text style={s.sheetTitle}>{t('categories.typeAddQuestion', { type: t(`ptype.${asking}`) })}</Text>
            <MoveWhat type={asking} into={categoryId} label={t('categories.typeNowIn')} from={typeCategoryId(asking)} />
            <View style={s.buttons}>
              <Button title={t('common.no')} onPress={() => setAsking(null)} style={{ flex: 1 }} />
              <Button
                title={t('categories.typeYes')}
                variant="primary"
                onPress={() => {
                  setTypeCategory(asking, categoryId);
                  close();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </Animated.View>
        )}
      </View>
    </BottomSheet>
  );
}

/**
 * «Что сюда класть?» for a new category: several types at once. On top — types with a name like the
 * category's (src/lib/typeMatch.ts), then its section's, then the rest; nothing is picked by itself.
 */
function ChooseSheet({ visible, categoryId, onClose }: { visible: boolean; categoryId: number; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  const cats = useCategories();
  const [picked, setPicked] = useState<Set<ProductType>>(new Set());
  const cat = cats.byId.get(categoryId);
  const section = cat?.parentId != null ? cats.byId.get(cat.parentId) : cat;
  const similar = visible
    ? similarTypes(
        cats.name(categoryId),
        (Object.keys(PRODUCT_TYPES) as ProductType[]).map((type) => [type, t(`ptype.${type}`)]),
      )
    : [];
  const moves = [...picked].reduce((n, type) => n + countTypeMoves(type, categoryId, -1), 0);
  const toggle = (type: ProductType) =>
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(type)) next.add(type);
      return next;
    });
  const done = () => {
    picked.forEach((type) => setTypeCategory(type, categoryId));
    setPicked(new Set());
    onClose();
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} height={0.85} title={<Text style={s.sheetTitle}>{t('categories.typesAsk')}</Text>}>
      <View style={{ flex: 1 }}>
        <TypeGroups
          isOn={(type) => picked.has(type)}
          onPick={toggle}
          first={section?.key?.split('.')[0]}
          top={{ title: t('categories.typesSimilar'), types: similar }}
          bottomInset={picked.size ? 150 : 80}
        />
        <View style={s.confirm}>
          {picked.size > 0 && (
            <>
              {moves > 0 && <Text style={s.count}>{t('categories.typesMoveHere', { count: moves })}</Text>}
              <Text style={s.muted}>{t('categories.typeHandKept')}</Text>
            </>
          )}
          <View style={s.buttons}>
            <Button title={t('categories.typesSkip')} onPress={onClose} style={{ flex: 1 }} />
            <Button title={t('categories.typesDone')} variant="primary" disabled={!picked.size} onPress={done} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

/**
 * What a move of a type does: where it goes (or went), how many of the app's placements follow, and that
 * hand-placed ones stay. `from` shows where it goes now instead of where it will.
 */
function MoveWhat({ type, into, label, from }: { type: ProductType; into: number; label: string; from?: number | null }) {
  const { t } = useTranslation();
  const s = useStyles();
  const moves = countTypeMoves(type, into, -1);
  return (
    <View style={{ gap: 8 }}>
      <View style={s.inline}>
        <Text style={s.muted}>{label}</Text>
        <CategoryChip id={from !== undefined ? from : into} />
      </View>
      {moves > 0 && <Text style={s.count}>{t('learn.moved', { count: moves })}</Text>}
      <Text style={s.muted}>{t('categories.typeHandKept')}</Text>
    </View>
  );
}

function Option({ title, onPress, children }: { title: string; onPress: () => void; children: ReactNode }) {
  const s = useStyles();
  return (
    <Tap highlight scaleTo={0.98} onPress={onPress} accessibilityRole="button" style={s.option}>
      <Text style={s.optionTitle}>{title}</Text>
      {children}
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    section: { ...t.headline, color: c.text, marginTop: 8 },
    muted: { ...t.subhead, color: c.muted },
    count: { ...t.footnote, color: c.muted },
    chipsCard: { padding: 12 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: 'transparent' },
    chipOwn: { borderColor: c.accent },
    chipAdd: { backgroundColor: 'transparent', borderColor: c.border },
    chipText: { ...t.subhead, color: c.text },
    chipCount: { ...t.footnote, color: c.muted },
    sheetTitle: { ...t.title, color: c.text },
    body: { gap: 10, paddingBottom: 4 },
    inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    option: { gap: 6, padding: 16, borderRadius: 16, backgroundColor: c.surface },
    optionTitle: { ...t.headline, color: c.text },
    // a panel over the bottom of the list, in the sheet's own color
    confirm: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 16, paddingBottom: 8, gap: 10, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 8 },
  }),
);
