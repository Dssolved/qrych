import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Tap } from '@/components/Tap';
import { Card, IconButton } from '@/components/ui';
import { updateSettings, useSettings } from '@/lib/settings';
import { STATS_BLOCKS, type StatsBlock } from '@/lib/statsBlocks';
import { makeStyles, usePalette } from '@/lib/theme';

const ROW_HEIGHT = 64;

/** Which blocks the Stats tab shows and in what order: minus takes one off, plus puts it at the end. */
export default function StatsBlocksScreen() {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const { statsBlocks } = useSettings();
  const { dragging, scrollProps } = useDragScrollLock();
  const available = STATS_BLOCKS.filter((block) => !statsBlocks.includes(block));

  const set = (list: StatsBlock[]) => updateSettings({ statsBlocks: list });
  const label = (block: StatsBlock) => (
    <View style={s.label}>
      <Text style={s.name} numberOfLines={1}>
        {t(`statsBlocks.${block}`)}
      </Text>
      <Text style={s.hint} numberOfLines={1}>
        {t(`statsBlocks.${block}Hint`)}
      </Text>
    </View>
  );

  return (
    <Animated.ScrollView animatedProps={scrollProps} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <Text style={s.section}>{t('statsBlocks.shown')}</Text>
      {statsBlocks.length === 0 ? (
        <Text style={s.hint}>{t('statsBlocks.empty')}</Text>
      ) : (
        <Card style={s.list}>
          <SortableList
            dragging={dragging}
            data={statsBlocks}
            keyOf={(block) => STATS_BLOCKS.indexOf(block)}
            rowHeight={ROW_HEIGHT}
            onReorder={(keys) => set(keys.map((key) => STATS_BLOCKS[key]))}
            renderRow={(block, handle) => (
              <View style={s.row}>
                <IconButton icon="remove" size={22} color={c.danger} onPress={() => set(statsBlocks.filter((x) => x !== block))} label={t('common.delete')} />
                {label(block)}
                {handle}
              </View>
            )}
          />
        </Card>
      )}

      {available.length > 0 && (
        <>
          <Text style={s.section}>{t('statsBlocks.available')}</Text>
          <Card style={s.list}>
            {available.map((block, i) => (
              <Tap key={block} highlight scaleTo={1} onPress={() => set([...statsBlocks, block])} style={[s.row, i > 0 && s.divider]}>
                <IconButton icon="add" size={22} color={c.accent} onPress={() => set([...statsBlocks, block])} label={t(`statsBlocks.${block}`)} />
                {label(block)}
              </Tap>
            ))}
          </Card>
        </>
      )}
    </Animated.ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    section: { ...t.headline, color: c.text, marginTop: 4 },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, height: ROW_HEIGHT, paddingLeft: 4, paddingRight: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    label: { flex: 1, gap: 2 },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    hint: { ...t.footnote, color: c.muted },
  }),
);
