import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Button, IconButton } from '@/components/ui';
import { deleteTag, tagUses } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { tagStats } from '@/lib/notes';
import { updateSettings, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

const ROW_HEIGHT = 56;

/** All tags: the order they are suggested in (drag) and deleting one from every operation (minus, then confirm). */
export function TagSettingsSheet({ onClose, onDeleted }: { onClose: () => void; onDeleted: (tag: string) => void }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { tagOrder } = useSettings();
  const uses = useDbQuery(tagUses, ['transactions']);
  const { dragging, scrollProps } = useDragScrollLock();
  const [confirming, setConfirming] = useState<string | null>(null);

  const stats = useMemo(() => tagStats(uses, tagOrder), [uses, tagOrder]);
  // the list wants number keys that stay the same while the order changes
  const keys = useMemo(() => new Map([...stats.map((x) => x.tag)].sort().map((tag, i) => [tag, i])), [stats]);
  const rows = stats.map((x) => ({ ...x, key: keys.get(x.tag)! }));

  const reorder = (order: number[]) =>
    updateSettings({ tagOrder: order.map((key) => rows.find((row) => row.key === key)!.tag) });

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.handle} />
        <Text style={s.title}>{t('tags.title')}</Text>
        {rows.length === 0 && <Text style={s.empty}>{t('tags.empty')}</Text>}
        <Animated.ScrollView animatedProps={scrollProps} style={s.list}>
          <SortableList
            dragging={dragging}
            data={rows}
            keyOf={(row) => row.key}
            rowHeight={ROW_HEIGHT}
            onReorder={reorder}
            renderRow={(row, handle) => (
              <View style={s.row}>
                {confirming === row.tag ? (
                  <IconButton icon="close" size={20} color={c.muted} onPress={() => setConfirming(null)} label={t('common.cancel')} />
                ) : (
                  <IconButton icon="remove" size={22} color={c.danger} onPress={() => setConfirming(row.tag)} label={t('common.delete')} />
                )}
                <View style={s.pill}>
                  <Text style={s.pillText} numberOfLines={1}>
                    {row.tag}
                  </Text>
                </View>
                <Text style={s.count}>{row.count}</Text>
                {confirming === row.tag ? (
                  <Button
                    title={t('common.delete')}
                    variant="danger"
                    style={s.delete}
                    onPress={() => {
                      deleteTag(row.tag);
                      onDeleted(row.tag);
                      setConfirming(null);
                    }}
                  />
                ) : (
                  handle
                )}
              </View>
            )}
          />
        </Animated.ScrollView>
        {confirming && <Text style={s.hint}>{t('tags.deleteHint')}</Text>}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 12, gap: 8 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.title, color: c.text, paddingHorizontal: 4 },
    empty: { ...t.body, color: c.muted, paddingHorizontal: 4, paddingBottom: 12 },
    list: { maxHeight: 420, flexGrow: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, height: ROW_HEIGHT, backgroundColor: c.bg },
    pill: { borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, flexShrink: 1 },
    pillText: { ...t.callout, color: c.accent },
    count: { ...t.footnote, color: c.muted, marginRight: 'auto', fontVariant: ['tabular-nums'] },
    delete: { paddingVertical: 6, paddingHorizontal: 12 },
    hint: { ...t.footnote, color: c.muted, paddingHorizontal: 4 },
  }),
);
