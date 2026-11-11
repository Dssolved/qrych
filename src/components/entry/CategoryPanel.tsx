import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Tap } from '@/components/Tap';
import { Button } from '@/components/ui';
import { frequentCategories } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { tileLines } from '@/lib/labels';
import { makeStyles, usePalette } from '@/lib/theme';
import { EMOJI } from '@/lib/typography';

type Tile = { key: string; id: number; icon: string; label: string; active: boolean; more: boolean; onPress: () => void };

/** Frequent picks as a row of chips on top, then sections; a section with subcategories opens in place, "back" sits at the bottom. */
export function CategoryPanel({
  kind,
  categoryId,
  openRoot,
  onOpen,
  onPick,
  fill = false,
}: {
  kind: Kind;
  categoryId: number | null;
  openRoot: number | null;
  onOpen: (id: number | null) => void;
  onPick: (id: number) => void;
  /** takes all the given height: the back button sits at the bottom, the room is above it (a sheet of fixed size) */
  fill?: boolean;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const frequentIds = useDbQuery(() => frequentCategories(kind, 8), ['transactions', 'items'], kind);
  const frequent = frequentIds.filter((cid) => cats.roots(kind).some((r) => r.id === cats.rootOf(cid)?.id && !cats.byId.get(cid)?.archived)).slice(0, 4);
  const selectedRoot = categoryId != null ? cats.rootOf(categoryId)?.id : undefined;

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

function CategoryTile({ tile }: { tile: Tile }) {
  const s = useStyles();
  const c = usePalette();
  // one line per word group, shrinking to fit: a long word gets smaller instead of breaking in the middle
  const lines = tileLines(tile.label);
  return (
    <View style={s.tileWrap}>
      <Tap onPress={tile.onPress} highlight style={[s.tile, tile.active && s.tileActive]}>
        <Text style={s.tileIcon}>{tile.icon}</Text>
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
    moreDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: c.faint },
  }),
);
