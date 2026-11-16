import { type ComponentRef, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { Button } from '@/components/ui';
import { createCategory, frequentCategories } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { freeColor, NO_ICON } from '@/lib/categoryLooks';
import { tileLines } from '@/lib/labels';
import { makeStyles, usePalette } from '@/lib/theme';
import { EMOJI } from '@/lib/typography';

type Tile = { key: string; id: number; icon: string; glyph?: IconName; label: string; active: boolean; more: boolean; onPress: () => void };

/** Frequent picks as a row of chips on top, then sections; a section with subcategories opens in place, "back" sits at the bottom. */
export function CategoryPanel({
  kind,
  categoryId,
  openRoot,
  onOpen,
  onPick,
  fill = false,
  onCreating,
}: {
  kind: Kind;
  categoryId: number | null;
  openRoot: number | null;
  onOpen: (id: number | null) => void;
  onPick: (id: number) => void;
  /** takes all the given height: the back button sits at the bottom, the room is above it (a sheet of fixed size) */
  fill?: boolean;
  /** the "＋" form is up (its field takes the keyboard) */
  onCreating?: (creating: boolean) => void;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const frequentIds = useDbQuery(() => frequentCategories(kind, 8), ['transactions', 'items'], kind);
  const frequent = frequentIds.filter((cid) => cats.roots(kind).some((r) => r.id === cats.rootOf(cid)?.id && !cats.byId.get(cid)?.archived)).slice(0, 4);
  const selectedRoot = categoryId != null ? cats.rootOf(categoryId)?.id : undefined;
  // "＋" turns the grid into a short form in the same place: no second sheet over a sheet (iOS shows those only nested)
  const [creating, setCreating] = useState(false);
  const onCreatingRef = useRef(onCreating);
  useEffect(() => {
    onCreatingRef.current = onCreating;
  });
  useEffect(() => {
    onCreatingRef.current?.(creating);
  }, [creating]);
  useEffect(() => () => onCreatingRef.current?.(false), []);
  const [lastRoot, setLastRoot] = useState(openRoot);
  if (openRoot !== lastRoot) {
    setLastRoot(openRoot);
    setCreating(false);
  }

  const tiles: Tile[] =
    openRoot == null
      ? cats.roots(kind).map((root) => {
          const more = cats.children(root.id).length > 0;
          return {
            key: `r${root.id}`,
            id: root.id,
            icon: root.icon,
            label: cats.name(root.id),
            active: selectedRoot === root.id,
            more,
            onPress: () => (more ? onOpen(root.id) : onPick(root.id)),
          };
        })
      : [
          {
            key: `w${openRoot}`,
            id: openRoot,
            icon: cats.icon(openRoot),
            label: t('picker.whole'),
            active: categoryId === openRoot,
            more: false,
            onPress: () => onPick(openRoot),
          },
          ...cats.children(openRoot).map(
            (ch): Tile => ({
              key: `c${ch.id}`,
              id: ch.id,
              icon: ch.icon,
              label: cats.name(ch.id),
              active: categoryId === ch.id,
              more: false,
              onPress: () => onPick(ch.id),
            }),
          ),
        ];
  tiles.push({ key: 'new', id: -1, icon: '', glyph: 'add', label: t('picker.add'), active: false, more: false, onPress: () => setCreating(true) });

  if (creating) {
    return (
      <NewCategoryForm
        kind={kind}
        parentId={openRoot}
        onCancel={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          onPick(id);
        }}
      />
    );
  }

  return (
    <View style={fill ? { flex: 1 } : { flexShrink: 1 }}>
      {openRoot == null && frequent.length > 0 && (
        <View style={s.frequent}>
          <Text style={s.sectionLabel}>{t('add.frequent')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {frequent.map((cid) => (
              <Tap key={cid} onPress={() => onPick(cid)} scaleTo={0.95} style={[s.freqChip, categoryId === cid && s.freqChipActive]}>
                <Text style={s.freqText} numberOfLines={1}>{`${cats.icon(cid)} ${cats.fullName(cid)}`}</Text>
              </Tap>
            ))}
          </ScrollView>
        </View>
      )}
      <ScrollView style={{ flexGrow: fill ? 1 : 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 4 }}>
        {openRoot != null && <Text style={s.sectionLabel}>{`${cats.icon(openRoot)} ${cats.name(openRoot)}`}</Text>}
        <Animated.View key={openRoot ?? 'roots'} entering={FadeIn.duration(160)} style={s.grid}>
          {tiles.map((tile) => (
            <CategoryTile key={tile.key} tile={tile} />
          ))}
        </Animated.View>
      </ScrollView>
      {openRoot != null && (
        <Button title={`‹ ${t('add.allCategories')}`} onPress={() => onOpen(null)} style={{ marginTop: 6 }} />
      )}
    </View>
  );
}

/** Pictographs and symbols, not letters or digits: every emoji lies above the letters of any script we meet (U+2190 on). */
const isEmoji = (text: string) =>
  [...text].every((ch) => {
    const cp = ch.codePointAt(0) ?? 0;
    // the joiner and the "draw as emoji" selector glue an emoji's parts together
    return cp >= 0x2190 || cp === 0x200d || cp === 0xfe0f;
  });

/** Name and, if wanted, an emoji: the rest (color, "fixed") is in Settings → Categories. */
function NewCategoryForm({ kind, parentId, onCancel, onCreated }: { kind: Kind; parentId: number | null; onCancel: () => void; onCreated: (id: number) => void }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string | null>(null);
  const [emojiFocused, setEmojiFocused] = useState(false);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // a focus in the same frame as the form appears is lost in a sheet on Android
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, []);
  const done = useRef(false);
  const create = () => {
    const clean = name.trim();
    if (!clean || done.current) return;
    done.current = true;
    // the same name next to it is that category, not a second one
    const siblings = parentId != null ? cats.children(parentId) : cats.roots(kind);
    const same = siblings.find((x) => cats.name(x.id).toLocaleLowerCase() === clean.toLocaleLowerCase());
    if (same) return onCreated(same.id);
    const color = parentId == null ? freeColor(c, kind, cats.roots(kind).map((r) => cats.colorKey(r.id))) : null;
    onCreated(createCategory({ kind, parentId, name: clean, icon: icon ?? NO_ICON, color, fixed: false }));
  };
  return (
    <Animated.View entering={FadeIn.duration(160)} style={s.form}>
      <Text style={s.sectionLabel}>
        {parentId != null ? `${t('categories.newSub')} · ${cats.icon(parentId)} ${cats.name(parentId)}` : t('categories.new')}
      </Text>
      <View style={s.nameRow}>
        {/* the emoji is typed, any one from the keyboard's own emoji: no list of ours to scroll; empty stays 📁 */}
        <View style={s.emojiBox}>
          <TextInput
            value={icon ?? ''}
            onChangeText={(v) => {
              // a second emoji replaces the first; letters and digits are not taken: a render puts the old one back
              const added = (icon && v.startsWith(icon) ? v.slice(icon.length) : v).trim();
              if (added && !isEmoji(added)) return redraw();
              setIcon(added.slice(0, 16) || null);
            }}
            onFocus={() => setEmojiFocused(true)}
            onBlur={() => setEmojiFocused(false)}
            caretHidden
            placeholder={NO_ICON}
            accessibilityLabel={t('categories.ownIcon')}
            style={[s.emojiInput, emojiFocused && s.emojiFocused]}
            textAlign="center"
            contextMenuHidden
          />
          <View style={s.emojiBadge} pointerEvents="none">
            <Icon name="emoji" size={14} color={c.muted} />
          </View>
        </View>
        <TextInput
          ref={input}
          value={name}
          onChangeText={setName}
          onSubmitEditing={create}
          placeholder={t('categories.namePlaceholder')}
          placeholderTextColor={c.faint}
          returnKeyType="done"
          style={s.nameInput}
        />
      </View>
      <View style={s.formButtons}>
        <Button title={t('common.cancel')} onPress={onCancel} style={{ flex: 1 }} />
        <Button title={t('categories.create')} variant="primary" disabled={!name.trim()} onPress={create} style={{ flex: 1 }} />
      </View>
    </Animated.View>
  );
}

function CategoryTile({ tile }: { tile: Tile }) {
  const s = useStyles();
  const c = usePalette();
  // one line per word group, shrinking to fit: a long word gets smaller instead of breaking in the middle
  const lines = tileLines(tile.label);
  return (
    <View style={s.tileWrap}>
      <Tap onPress={tile.onPress} highlight style={[s.tile, tile.active && s.tileActive]}>
        {tile.glyph ? <Icon name={tile.glyph} size={26} color={c.muted} /> : <Text style={s.tileIcon}>{tile.icon}</Text>}
        <Text
          style={[s.tileText, tile.active && { color: c.text }]}
          numberOfLines={Math.max(1, lines.length)}
          adjustsFontSizeToFit
          minimumFontScale={0.7}>
          {lines.join('\n')}
        </Text>
        {tile.more && <View style={s.moreDot} />}
      </Tap>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // one left edge with the chips and the tiles (the tiles' own padding is taken back by the grid's margin)
    sectionLabel: { ...t.footnote, color: c.muted, marginBottom: 4, marginTop: 2 },
    frequent: { marginBottom: 8 },
    chips: { gap: 6 },
    freqChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      maxWidth: 220,
    },
    freqChipActive: { borderColor: c.accent },
    freqText: { ...t.subhead, color: c.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
    tileWrap: { width: '25%', padding: 3 },
    tile: {
      height: 74,
      borderRadius: 14,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 4,
      gap: 3,
      borderWidth: 1.5,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    tileActive: { borderColor: c.accent, backgroundColor: c.surfaceAlt },
    tileIcon: { fontSize: EMOJI.tile },
    tileText: { ...t.micro, color: c.muted, textAlign: 'center', alignSelf: 'stretch' },
    form: { gap: 8, paddingBottom: 4 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 14, padding: 6, paddingRight: 12 },
    emojiBox: { width: 48, height: 48 },
    emojiInput: { flex: 1, borderRadius: 12, backgroundColor: c.surfaceAlt, fontSize: EMOJI.big, padding: 0, color: c.text },
    emojiFocused: { borderWidth: 1.5, borderColor: c.accent },
    emojiBadge: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
    nameInput: { ...t.body, flex: 1, color: c.text, padding: 0 },
    formButtons: { flexDirection: 'row', gap: 10, marginTop: 4 },
    moreDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: c.faint },
  }),
);
