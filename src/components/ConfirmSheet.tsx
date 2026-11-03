import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '@/lib/theme';

import { Button } from './ui';

/** A question as a bottom sheet in the app's look (the system alert looks foreign): title, text, cancel / confirm. */
export function ConfirmSheet({
  visible,
  title,
  lines,
  confirm,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  lines: string[];
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal visible animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.handle} />
        <Text style={s.title}>{title}</Text>
        {lines.map((line) => (
          <Text key={line} style={s.text}>
            {line}
          </Text>
        ))}
        <View style={s.buttons}>
          <Button title={t('common.cancel')} onPress={onClose} style={s.button} />
          <Button title={confirm} variant="primary" onPress={onConfirm} style={s.button} />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay },
    sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, gap: 8 },
    handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginVertical: 10 },
    title: { ...t.title, color: c.text },
    text: { ...t.body, color: c.muted },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
    button: { flex: 1 },
  }),
);
