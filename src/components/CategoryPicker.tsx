import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { colors } from '@/lib/theme';

type Props = {
  visible: boolean;
  kind: Kind;
  title?: string;
  selectedId?: number | null;
  onPick: (categoryId: number) => void;
  onClose: () => void;
};

// Mounted only while open, so the expanded group resets to the current selection every time.
export function CategoryPicker(props: Props) {
  return props.visible ? <PickerSheet {...props} /> : null;
}

function PickerSheet({ kind, title = 'Категория', selectedId, onPick, onClose }: Props) {
  const cats = useCategories();
  const insets = useSafeAreaInsets();
  const selectedRoot = selectedId != null ? cats.rootOf(selectedId)?.id : undefined;
  const [expanded, setExpanded] = useState<number | undefined>(selectedRoot);

  const pick = (id: number) => {
    onPick(id);
    onClose();
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <Text style={s.title}>{title}</Text>
        <ScrollView>
          {cats.roots(kind).map((root) => {
            const kids = cats.children(root.id);
            const open = expanded === root.id;
            return (
              <View key={root.id}>
                <Pressable
                  style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.cardPressed }]}
                  onPress={() => (kids.length ? setExpanded(open ? undefined : root.id) : pick(root.id))}>
                  <Text style={[s.rowText, selectedId === root.id && { color: colors.accent }]}>
                    {root.icon} {root.name}
                  </Text>
                  {kids.length > 0 && <Text style={s.chevron}>{open ? '▾' : '▸'}</Text>}
                </Pressable>
                {open && (
                  <View style={s.chips}>
                    {kids.map((c) => (
                      <Chip key={c.id} label={`${c.icon} ${c.name}`} active={selectedId === c.id} onPress={() => pick(c.id)} />
                    ))}
                    <Chip label={`Весь «${root.name}»`} active={selectedId === root.id} onPress={() => pick(root.id)} />
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.chip, active && { borderColor: colors.accent }, pressed && { opacity: 0.6 }]}>
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    maxHeight: '80%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', paddingHorizontal: 20, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  rowText: { color: colors.text, fontSize: 17, flex: 1 },
  chevron: { color: colors.muted, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, paddingBottom: 12 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { color: colors.text, fontSize: 15 },
});
