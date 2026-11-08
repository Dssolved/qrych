import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Kind } from '@/db/schema';
import { useKeyboardPadding } from '@/hooks/useKeyboardPadding';
import { makeStyles } from '@/lib/theme';

import { CategoryPanel } from './entry/CategoryPanel';

type Props = {
  visible: boolean;
  kind: Kind;
  title?: string;
  subtitle?: string;
  selectedId?: number | null;
  /** above the categories, for what else is set on the same thing */
  header?: ReactNode;
  onPick: (categoryId: number) => void;
  onClose: () => void;
};

/** The same category grid as on manual entry, in a sheet. Mounted only while open, so an opened section resets. */
export function CategoryPicker(props: Props) {
  return props.visible ? <PickerSheet {...props} /> : null;
}

function PickerSheet({ kind, title, subtitle, selectedId, header, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  const aboveKeyboard = useKeyboardPadding(8);
  const [openRoot, setOpenRoot] = useState<number | null>(null);

  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <Animated.View style={[s.sheet, aboveKeyboard]}>
        <View style={s.handle} />
        <Text style={s.title} numberOfLines={2}>
          {title ?? t('picker.title')}
        </Text>
        {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
        {header && <View style={s.header}>{header}</View>}
        <CategoryPanel kind={kind} categoryId={selectedId ?? null} openRoot={openRoot} onOpen={setOpenRoot} onPick={onPick} />
      </Animated.View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { maxHeight: '82%', backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 12 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.headline, color: c.text, paddingHorizontal: 8 },
    subtitle: { ...t.footnote, color: c.muted, paddingHorizontal: 8, marginTop: 2 },
    header: { paddingHorizontal: 8, marginVertical: 4 },
  }),
);
