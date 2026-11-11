import { router, Stack, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { BottomSheet } from '@/components/BottomSheet';
import { CATEGORY_ROW_HEIGHT, CategoryRow } from '@/components/CategoryRow';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { DeleteOperationsOption } from '@/components/DeleteOperationsOption';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton, Toggle } from '@/components/ui';
import {
  categoryDeleteInfo,
  createCategory,
  deleteCategory,
  reorderCategories,
  setCategoryArchived,
  updateCategory,
} from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { categoryColor, makeStyles, type Palette, usePalette } from '@/lib/theme';
import { EMOJI as EMOJI_SIZE } from '@/lib/typography';
import { openScreen } from '@/lib/nav';

const EMOJI: Record<Kind, string[]> = {
  expense: [
    '🛒', '🥩', '🍞', '🥛', '🍎', '🥦', '🍫', '☕', '🍔', '🍕', '🍣', '🍺',
    '🚌', '🚕', '⛽', '🚗', '✈️', '🏠', '💡', '📱', '💻', '🎮', '🎬', '🎵',
    '📚', '🎓', '💊', '🏥', '💪', '⚽', '👕', '👟', '💇', '🎁', '🐶', '👶',
    '🧴', '🧹', '🔧', '🛍️', '📦', '🎉', '❤️', '🙏', '💳', '🏦', '💬', '🏷️',
  ],
  income: [
    '💰', '💵', '💳', '🏦', '📈', '🎓', '💼', '🧾', '🎁', '🤝', '🏠', '🪙',
    '💸', '🏆', '🛠️', '💻', '📦', '❤️', '🔁', '💬', '🏷️', '⭐', '🌱', '🎉',
  ],
};

export default function CategoryEditScreen() {
  const params = useLocalSearchParams<{ id: string; kind?: Kind; parent?: string }>();
  const isNew = params.id === 'new';
  const cats = useCategories();
  const cat = isNew ? undefined : cats.byId.get(Number(params.id));

  // a category deleted from this screen disappears from the index before the screen closes
  if (!isNew && !cat) return null;
  return (
    <Editor
      key={params.id}
      id={cat?.id ?? null}
      parentId={isNew ? (params.parent ? Number(params.parent) : null) : (cat?.parentId ?? null)}
      kindParam={params.kind ?? 'expense'}
    />
  );
}

function Editor({ id, parentId, kindParam }: { id: number | null; parentId: number | null; kindParam: Kind }) {
  const { dragging, scrollProps } = useDragScrollLock();
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();

  const cat = id != null ? cats.byId.get(id) : undefined;
  const parent = parentId != null ? cats.byId.get(parentId) : undefined;
  const kind: Kind = cat?.kind ?? parent?.kind ?? kindParam;
  const isRoot = parentId == null;

  const [name, setName] = useState(id != null ? cats.name(id) : '');
  const [icon, setIcon] = useState(cat?.icon ?? EMOJI[kind][0]);
  const [color, setColor] = useState<string | null>(() => cat?.color ?? cat?.key ?? (isRoot ? freeColor(c, kind, cats.roots(kind).map((r) => cats.colorKey(r.id))) : null));
  const [ownEmoji, setOwnEmoji] = useState('');
  const [problem, setProblem] = useState<string>();
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deleteOperations, setDeleteOperations] = useState(false);
  // a new section is created as a whole: these wait for Create; a subcategory starts with the section's icon
  const [fixedDraft, setFixedDraft] = useState(false);
  const [subDrafts, setSubDrafts] = useState<{ name: string; icon: string }[]>([]);
  const [subName, setSubName] = useState('');
  const [iconFor, setIconFor] = useState<number | null>(null);

  // the name is saved a moment after typing stops (the keyboard can be hidden without ending the edit),
  // and right away on leaving the screen
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveName = (value: string) => {
    clearTimeout(timer.current);
    unsaved.current = null;
    if (id == null || !value.trim()) return;
    updateCategory(id, { name: value.trim() === cats.defaultName(id) ? null : value });
  };
  const saveNameRef = useRef(saveName);
  useEffect(() => {
    saveNameRef.current = saveName;
  });
  useEffect(
    () => () => {
      if (unsaved.current != null) saveNameRef.current(unsaved.current);
    },
    [],
  );

  const pickIcon = (value: string) => {
    setIcon(value);
    if (id != null) updateCategory(id, { icon: value });
  };
  const pickColor = (value: string) => {
    setColor(value);
    if (id != null) updateCategory(id, { color: value });
  };

  const deleteInfo = useDbQuery(() => (id != null ? categoryDeleteInfo(id) : { subs: 0, operations: 0 }), ['items', 'categories'], id ?? 'new');
  const defaultName = id != null ? cats.defaultName(id) : null;
  const subs = id != null && isRoot ? cats.allChildren(id).filter((x) => !x.deleted) : [];

  // a double tap on Create must not add the category twice
  const created = useRef(false);
  const create = () => {
    if (created.current) return;
    if (!name.trim()) return setProblem(t('categories.needName'));
    created.current = true;
    const newId = createCategory({ kind, parentId, name, icon, color: isRoot ? color : null, fixed: fixedDraft });
    subDrafts.forEach((sub) => createCategory({ kind, parentId: newId, ...sub }));
    router.back();
  };

  const addSubDraft = () => {
    if (!subName.trim()) return;
    setSubDrafts((list) => [...list, { name: subName.trim(), icon }]);
    setSubName('');
  };

  const removeCategory = () => {
    setDeleteAsk(false);
    setTimeout(() => {
      router.back();
      deleteCategory(id!, deleteOperations);
    }, SHEET_CLOSE_MS);
  };

  const title = id != null ? `${icon} ${cats.name(id)}` : t(isRoot ? 'categories.new' : 'categories.newSub');
  const tileColor = isRoot ? color : cats.colorKey(parentId);

  return (
    <>
      <Stack.Screen options={{ title }} />
      <KeyboardScrollView lockProps={scrollProps} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Card style={s.nameCard}>
          <EmojiTile emoji={icon} colorKey={tileColor} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.label}>{t('categories.name')}</Text>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                setProblem(undefined);
                unsaved.current = v;
                clearTimeout(timer.current);
                timer.current = setTimeout(() => saveName(v), 500);
              }}
              onEndEditing={(e) => saveName(e.nativeEvent.text)}
              placeholder={t('categories.namePlaceholder')}
              placeholderTextColor={c.faint}
              style={s.input}
              returnKeyType="done"
            />
          </View>
        </Card>
        {problem && <Text style={s.problem}>{problem}</Text>}
        {cat?.renamed && defaultName && (
          <Tap
            onPress={() => {
              updateCategory(cat.id, { name: null });
              setName(defaultName);
            }}
            style={s.link}>
            <Text style={s.linkText}>{t('categories.resetName', { name: defaultName })}</Text>
          </Tap>
        )}

        <Text style={s.section}>{t('categories.icon')}</Text>
        <Card style={s.emojiCard}>
          <Grid
            items={EMOJI[kind]}
            columns={8}
            render={(e) => (
              <Tap highlight onPress={() => pickIcon(e)} style={[s.emoji, icon === e && s.emojiActive]}>
                <Text style={s.emojiText}>{e}</Text>
              </Tap>
            )}
          />
          <TextInput
            value={ownEmoji}
            onChangeText={(v) => {
              setOwnEmoji(v);
              const value = v.trim().slice(0, 16);
              if (value) pickIcon(value);
            }}
            placeholder={t('categories.ownIcon')}
            placeholderTextColor={c.faint}
            style={s.ownEmoji}
          />
        </Card>

        {isRoot && (
          <>
            <Text style={s.section}>{t('categories.color')}</Text>
            <Card style={s.colors}>
              <Grid
                items={colorChoices(c, kind)}
                columns={8}
                cellHeight={44}
                render={(key) => (
                  <Tap onPress={() => pickColor(key)} scaleTo={0.85} style={[s.swatchRing, color === key && { borderColor: c.text }]}>
                    <View style={[s.swatch, { backgroundColor: categoryColor(c, key).color }]} />
                  </Tap>
                )}
              />
            </Card>
          </>
        )}

        {kind === 'expense' && (
          <Card style={s.list}>
            {/* a subcategory of a fixed section is fixed with it: shown on, not switched here
                (DECISIONS «Обязательные подкатегории») */}
            {parent?.fixed ? (
              <View style={s.toggleRow} accessibilityRole="switch" accessibilityState={{ checked: true, disabled: true }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.toggleTitle}>{t('categories.fixed')}</Text>
                  <Text style={s.hint}>{t('categories.fixedBySection', { name: cats.name(parent.id) })}</Text>
                </View>
                <View style={{ opacity: 0.5 }}>
                  <Toggle value />
                </View>
              </View>
            ) : (
              <Tap
                highlight
                onPress={() => (cat ? updateCategory(cat.id, { fixed: !cat.fixed }) : setFixedDraft(!fixedDraft))}
                style={s.toggleRow}
                accessibilityRole="switch"
                accessibilityState={{ checked: cat?.fixed ?? fixedDraft }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.toggleTitle}>{t('categories.fixed')}</Text>
                  <Text style={s.hint}>{t(isRoot ? 'categories.fixedHint' : 'categories.fixedSubHint')}</Text>
                </View>
                <Toggle value={cat?.fixed ?? fixedDraft} />
              </Tap>
            )}
          </Card>
        )}

        {id == null && isRoot && (
          <>
            <Text style={s.section}>{t('categories.subcategories')}</Text>
            {subDrafts.length > 0 && (
              <Card style={s.list}>
                {subDrafts.map((sub, i) => (
                  <Tap key={`${sub.name}${i}`} highlight onPress={() => setIconFor(i)} style={s.subDraft}>
                    <EmojiTile emoji={sub.icon} colorKey={tileColor} size={38} />
                    <Text style={s.toggleTitle} numberOfLines={1}>
                      {sub.name}
                    </Text>
                    <IconButton
                      icon="close"
                      size={20}
                      color={c.muted}
                      label={t('common.delete')}
                      onPress={() => setSubDrafts((list) => list.filter((_, j) => j !== i))}
                    />
                  </Tap>
                ))}
              </Card>
            )}
            <TextInput
              value={subName}
              onChangeText={setSubName}
              onSubmitEditing={addSubDraft}
              submitBehavior="submit"
              placeholder={t('categories.subName')}
              placeholderTextColor={c.faint}
              style={s.ownEmoji}
              returnKeyType="done"
            />
            <Button title={t('categories.addSub')} icon="add" disabled={!subName.trim()} onPress={addSubDraft} />
          </>
        )}

        {id == null ? (
          <Button title={t('categories.create')} variant="primary" onPress={create} style={{ marginTop: 8 }} />
        ) : (
          <>
            {isRoot && (
              <>
                <Text style={s.section}>{t('categories.subcategories')}</Text>
                {subs.some((x) => !x.archived) && (
                  <Card style={s.list}>
                    <SortableList
                      dragging={dragging}
                      data={subs.filter((x) => !x.archived)}
                      keyOf={(x) => x.id}
                      rowHeight={CATEGORY_ROW_HEIGHT}
                      onReorder={reorderCategories}
                      renderRow={(sub, handle) => (
                        <CategoryRow
                          cat={sub}
                          handle={handle}
                          onPress={() => openScreen({ pathname: '/categories/[id]', params: { id: String(sub.id) } })}
                        />
                      )}
                    />
                  </Card>
                )}
                {subs.some((x) => x.archived) && (
                  <Card style={s.list}>
                    {subs
                      .filter((x) => x.archived)
                      .map((sub) => (
                        <View key={sub.id} style={{ height: CATEGORY_ROW_HEIGHT }}>
                          <CategoryRow
                            cat={sub}
                            onPress={() => openScreen({ pathname: '/categories/[id]', params: { id: String(sub.id) } })}
                          />
                        </View>
                      ))}
                  </Card>
                )}
                <Button
                  title={t('categories.addSub')}
                  icon="add"
                  onPress={() => openScreen({ pathname: '/categories/[id]', params: { id: 'new', parent: String(id) } })}
                />
              </>
            )}

            <View style={s.actions}>
              {cat?.archived ? (
                <Button title={t('categories.restore')} icon="unarchive" onPress={() => setCategoryArchived(id, false)} />
              ) : (
                <>
                  <Button
                    title={t('categories.archive')}
                    icon="archive"
                    onPress={() => {
                      setCategoryArchived(id, true);
                      router.back();
                    }}
                  />
                  <Text style={s.hint}>{t('categories.archiveHint')}</Text>
                </>
              )}
              <Button
                title={t(isRoot ? 'categories.delete' : 'categories.deleteSub')}
                variant="danger"
                onPress={() => {
                  setDeleteOperations(false);
                  setDeleteAsk(true);
                }}
              />
            </View>
          </>
        )}
      </KeyboardScrollView>
      <ConfirmSheet
        visible={deleteAsk}
        title={t('categories.deleteConfirm', { name: cats.name(id) })}
        lines={deleteInfo.subs > 0 ? [t('categories.deleteSubs', { n: deleteInfo.subs })] : []}
        confirm={t('common.delete')}
        danger
        onClose={() => setDeleteAsk(false)}
        onConfirm={removeCategory}>
        {deleteInfo.operations > 0 && (
          <DeleteOperationsOption
            title={t('categories.deleteOperations', { n: deleteInfo.operations })}
            hint={t(deleteOperations ? 'categories.deleteOperationsOn' : 'categories.deleteOperationsOff')}
            value={deleteOperations}
            onChange={setDeleteOperations}
          />
        )}
      </ConfirmSheet>
      <IconSheet
        visible={iconFor != null}
        kind={kind}
        value={iconFor != null ? subDrafts[iconFor]?.icon : undefined}
        onClose={() => setIconFor(null)}
        onPick={(value) => {
          setSubDrafts((list) => list.map((sub, i) => (i === iconFor ? { ...sub, icon: value } : sub)));
          setIconFor(null);
        }}
      />
      <KeyboardHideButton />
    </>
  );
}

/** The icon of a subcategory that does not exist yet, so it has no screen of its own to open. */
function IconSheet({ visible, kind, value, onPick, onClose }: { visible: boolean; kind: Kind; value?: string; onPick: (icon: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={<Text style={s.section}>{t('categories.icon')}</Text>}>
        <Grid
          items={EMOJI[kind]}
          columns={8}
          render={(e) => (
            <Tap highlight onPress={() => onPick(e)} style={[s.emoji, value === e && s.emojiActive]}>
              <Text style={s.emojiText}>{e}</Text>
            </Tap>
          )}
        />
    </BottomSheet>
  );
}

/** Equal cells sized from the measured width (percent widths with aspectRatio leave gaps on Android). */
function Grid({
  items,
  columns,
  cellHeight,
  render,
}: {
  items: string[];
  columns: number;
  cellHeight?: number;
  render: (item: string) => ReactNode;
}) {
  const [width, setWidth] = useState(0);
  // a share of the width, not a rounded-down size: the remainder (up to 7 dp) piled up on the right,
  // and the whole grid looked shifted left in its card
  const cell = { width: `${100 / columns}%` as const, height: cellHeight ?? width / columns };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 &&
        items.map((item) => (
          <View key={item} style={[cell, { alignItems: 'center', justifyContent: 'center' }]}>
            {render(item)}
          </View>
        ))}
    </View>
  );
}

/** Expense sections pick from the expense colors; income ones see their own colors first. */
function colorChoices(c: Palette, kind: Kind): string[] {
  const keys = Object.keys(c.categories);
  const income = keys.filter((k) => k.startsWith('income.'));
  const expense = keys.filter((k) => !k.startsWith('income.'));
  return kind === 'income' ? [...income, ...expense.filter((k) => k !== 'other')] : expense;
}

/** First palette color no other section of this kind uses yet, so a new section stands out in charts. */
function freeColor(c: Palette, kind: Kind, used: (string | null)[]): string {
  const taken = new Set(used);
  return colorChoices(c, kind).find((k) => k !== 'other' && !taken.has(k)) ?? 'other';
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    nameCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    label: { ...t.footnote, color: c.muted },
    input: { ...t.title, color: c.text, padding: 0 },
    problem: { ...t.subhead, color: c.danger },
    link: { alignSelf: 'flex-start', paddingVertical: 2 },
    linkText: { ...t.subhead, color: c.muted, textDecorationLine: 'underline' },
    section: { ...t.headline, color: c.text, marginTop: 8 },
    emojiCard: { padding: 10, gap: 8 },
    emoji: { width: '92%', height: '92%', alignItems: 'center', justifyContent: 'center', borderRadius: 10, overflow: 'hidden' },
    emojiActive: { backgroundColor: c.surfaceAlt },
    emojiText: { fontSize: EMOJI_SIZE.big },
    ownEmoji: { ...t.body, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    colors: { padding: 10 },
    swatchRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 28, height: 28, borderRadius: 14 },
    list: { padding: 0, overflow: 'hidden' },
    actions: { gap: 10, marginTop: 16 },
    hint: { ...t.footnote, color: c.muted },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    toggleTitle: { ...t.body, fontWeight: '500', color: c.text, flex: 1 },
    subDraft: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 8, paddingVertical: 8 },
  }),
);
