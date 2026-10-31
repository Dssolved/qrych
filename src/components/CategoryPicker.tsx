import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';

type Props = {
  visible: boolean;
  kind: Kind;
  title?: string;
  subtitle?: string;
  selectedId?: number | null;
  /** section to open right away, e.g. the one tapped in a grid */
  initialRootId?: number;
  onPick: (categoryId: number) => void;
  onClose: () => void;
};

// Mounted only while open, so the expanded section resets every time.
export function CategoryPicker(props: Props) {
  return props.visible ? <PickerSheet {...props} /> : null;
}

function PickerSheet({ kind, title, subtitle, selectedId, initialRootId, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState<number | undefined>(
    initialRootId ?? (selectedId != null ? cats.rootOf(selectedId)?.id : undefined),
  );

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={s.handle} />
        <Text style={s.title} numberOfLines={2}>
          {title ?? t('picker.title')}
        </Text>
        {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
        <ScrollView contentContainerStyle={{ paddingBottom: 8 }}>
          {cats.roots(kind).map((root) => {
            const kids = cats.children(root.id);
            const open = expanded === root.id;
            const active = selectedId != null && cats.rootOf(selectedId)?.id === root.id;
            return (
              <View key={root.id}>
                <Pressable
                  style={({ pressed }) => [s.row, pressed && { backgroundColor: c.pressed }]}
                  onPress={() => (kids.length ? setExpanded(open ? undefined : root.id) : onPick(root.id))}>
                  <Text style={s.rowIcon}>{root.icon}</Text>
                  <Text style={[s.rowText, active && { color: c.accent }]}>{cats.name(root.id)}</Text>
                  {kids.length > 0 && <Icon name={open ? 'collapse' : 'expand'} size={22} color={c.muted} />}
                </Pressable>
                {open && (
                  <View style={s.chips}>
                    {kids.map((k) => (
                      <Chip key={k.id} label={`${k.icon} ${cats.name(k.id)}`} active={selectedId === k.id} onPress={() => onPick(k.id)} />
                    ))}
                    <Chip label={t('picker.whole')} active={selectedId === root.id} onPress={() => onPick(root.id)} />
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
  const s = useStyles();
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.chip, active && { borderColor: c.accent }, pressed && { backgroundColor: c.pressed }]}>
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { maxHeight: '82%', backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { color: c.text, fontSize: 18, fontWeight: '700', paddingHorizontal: 20 },
    subtitle: { color: c.muted, fontSize: 13, paddingHorizontal: 20, marginTop: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
    rowIcon: { fontSize: 22, width: 28, textAlign: 'center' },
    rowText: { color: c.text, fontSize: 16, flex: 1 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 60, paddingRight: 20, paddingBottom: 12 },
    chip: {
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      borderRadius: 18,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    chipText: { color: c.text, fontSize: 14 },
  }),
);
