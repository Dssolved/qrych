import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { BottomSheet } from '@/components/BottomSheet';
import { CATEGORY_ROW_HEIGHT, CategoryRow } from '@/components/CategoryRow';
import { DeleteChoice, type DeleteMode, TypesGo } from '@/components/CategoryLeave';
import { CategoryPicker } from '@/components/CategoryPicker';
import { CategoryTypes } from '@/components/CategoryTypes';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { Icon } from '@/components/Icon';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton, Toggle } from '@/components/ui';
import {
  categoryDeleteInfo,
  categoryWithSubs,
  createCategory,
  deleteCategory,
  moveAndDeleteCategory,
  moveSubcategory,
  reorderCategories,
  setCategoryArchived,
  typesLeaving,
  updateCategory,
} from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';
import { CATEGORY_EMOJI as EMOJI, colorChoices, freeColor } from '@/lib/categoryLooks';
import { EmojiChooser, Grid } from '@/components/EmojiChooser';
import { openScreen } from '@/lib/nav';


export default function CategoryEditScreen() {
  const params = useLocalSearchParams<{ id: string; kind?: Kind; parent?: string; ask?: string }>();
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
      askTypes={params.ask === 'types'}
    />
  );
}

function Editor({ id, parentId, kindParam, askTypes }: { id: number | null; parentId: number | null; kindParam: Kind; askTypes: boolean }) {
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
  const [problem, setProblem] = useState<string>();
  const [deleteAsk, setDeleteAsk] = useState(false);
  // what happens to the purchases of a deleted category (wave 10): moved, kept in history, or deleted with it
  const [deleteMode, setDeleteMode] = useState<DeleteMode>('keep');
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [pickingTarget, setPickingTarget] = useState(false);
  const [archiveAsk, setArchiveAsk] = useState(false);
  const [pickingSection, setPickingSection] = useState(false);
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
  // the types that go here now, and where each goes once it is gone — asked only while a sheet is open
  const leaving = deleteAsk || archiveAsk ? typesLeaving(categoryWithSubs(id!)) : [];
  const moving = deleteMode === 'move' && deleteTarget != null && deleteInfo.operations > 0;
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
    // an expense category goes on to its own screen and asks what goes into it (wave 10)
    if (kind === 'expense') router.replace({ pathname: '/categories/[id]', params: { id: String(newId), ask: 'types' } });
    else router.back();
  };

  const addSubDraft = () => {
    if (!subName.trim()) return;
    setSubDrafts((list) => [...list, { name: subName.trim(), icon }]);
    setSubName('');
  };

  const askDelete = () => {
    // a subcategory's purchases go to its section by default — where its types go anyway (rule 2);
    // a section's are kept in history unless the person picks where
    setDeleteTarget(parentId);
    setDeleteMode(parentId != null && deleteInfo.operations > 0 ? 'move' : 'keep');
    setDeleteAsk(true);
  };
  const removeCategory = () => {
    setDeleteAsk(false);
    setTimeout(() => {
      router.back();
      if (moving) moveAndDeleteCategory(id!, deleteTarget!);
      else deleteCategory(id!, deleteMode === 'delete');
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

        {/* a subcategory can go under another section (wave 10): its purchases and types go with it */}
        {id != null && parent && (
          <Card style={s.list}>
            <Tap highlight onPress={() => setPickingSection(true)} style={s.toggleRow}>
              <Text style={s.toggleTitle}>{t('categories.section')}</Text>
              <Text style={s.sectionValue} numberOfLines={1}>{`${parent.icon} ${cats.name(parent.id)}`}</Text>
              <Icon name="chevronRight" size={22} color={c.faint} />
            </Tap>
          </Card>
        )}

        <Text style={s.section}>{t('categories.icon')}</Text>
        <Card style={s.emojiCard}>
          <EmojiChooser kind={kind} value={icon} onPick={(value) => pickIcon(value)} />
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

        {id != null && kind === 'expense' && <CategoryTypes categoryId={id} askFirst={askTypes} hideWhenEmpty={isRoot && subs.length > 0} />}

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
                      // where its types go is said first; with none it just goes
                      if (typesLeaving(categoryWithSubs(id)).length) return setArchiveAsk(true);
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
                onPress={askDelete}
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
          <DeleteChoice
            mode={deleteMode}
            target={deleteTarget}
            operations={deleteInfo.operations}
            onMode={setDeleteMode}
            onPickTarget={() => {
              setDeleteAsk(false);
              setTimeout(() => setPickingTarget(true), SHEET_CLOSE_MS);
            }}
          />
        )}
        {leaving.length > 0 && (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Text style={s.hint}>{t('categories.deleteNew')}</Text>
            <TypesGo leaving={leaving} into={moving ? deleteTarget : undefined} />
          </View>
        )}
      </ConfirmSheet>
      <CategoryPicker
        visible={pickingTarget}
        kind={kind}
        title={t('categories.deleteMove')}
        selectedId={deleteTarget}
        onClose={() => {
          setPickingTarget(false);
          setTimeout(() => setDeleteAsk(true), SHEET_CLOSE_MS);
        }}
        onPick={(target) => {
          setPickingTarget(false);
          // the category itself or one of its own subcategories can't take its purchases
          if (id != null && !categoryWithSubs(id).includes(target)) {
            setDeleteTarget(target);
            setDeleteMode('move');
          }
          setTimeout(() => setDeleteAsk(true), SHEET_CLOSE_MS);
        }}
      />
      <ConfirmSheet
        visible={archiveAsk}
        title={t('categories.archiveConfirm', { name: cats.name(id) })}
        lines={[t('categories.archiveKeeps')]}
        confirm={t('categories.archive')}
        onClose={() => setArchiveAsk(false)}
        onConfirm={() => {
          setArchiveAsk(false);
          setTimeout(() => {
            router.back();
            setCategoryArchived(id!, true);
          }, SHEET_CLOSE_MS);
        }}>
        <TypesGo leaving={leaving} />
      </ConfirmSheet>
      <BottomSheet visible={pickingSection} onClose={() => setPickingSection(false)} title={<Text style={s.section}>{t('categories.sectionPick')}</Text>}>
        <Card style={s.list}>
          {cats.roots(kind).map((root) => (
            <Tap
              key={root.id}
              highlight
              onPress={() => {
                if (id != null) moveSubcategory(id, root.id);
                setPickingSection(false);
              }}
              style={s.subDraft}>
              <EmojiTile emoji={root.icon} colorKey={cats.colorKey(root.id)} size={38} />
              <Text style={s.toggleTitle} numberOfLines={1}>
                {cats.name(root.id)}
              </Text>
              {root.id === parentId && <Icon name="check" size={22} color={c.text} />}
            </Tap>
          ))}
        </Card>
      </BottomSheet>
      <IconSheet
        visible={iconFor != null}
        kind={kind}
        value={iconFor != null ? subDrafts[iconFor]?.icon : undefined}
        onClose={() => setIconFor(null)}
        onPick={(value, own) => {
          setSubDrafts((list) => list.map((sub, i) => (i === iconFor ? { ...sub, icon: value } : sub)));
          // a tap on the grid is the choice; typing one's own goes on until the sheet is closed
          if (!own) setIconFor(null);
        }}
      />
      <KeyboardHideButton />
    </>
  );
}

/** The icon of a subcategory that does not exist yet, so it has no screen of its own to open: the ready ones and one's own. */
function IconSheet({ visible, kind, value, onPick, onClose }: { visible: boolean; kind: Kind; value?: string; onPick: (icon: string, own: boolean) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStyles();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={<Text style={s.section}>{t('categories.icon')}</Text>}>
      <EmojiChooser kind={kind} value={value} onPick={onPick} />
    </BottomSheet>
  );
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
    ownEmoji: { ...t.body, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    colors: { padding: 10 },
    swatchRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
    swatch: { width: 28, height: 28, borderRadius: 14 },
    list: { padding: 0, overflow: 'hidden' },
    actions: { gap: 10, marginTop: 16 },
    hint: { ...t.footnote, color: c.muted },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    toggleTitle: { ...t.body, fontWeight: '500', color: c.text, flex: 1 },
    sectionValue: { ...t.body, color: c.muted, flexShrink: 1 },
    subDraft: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 8, paddingVertical: 8 },
  }),
);
