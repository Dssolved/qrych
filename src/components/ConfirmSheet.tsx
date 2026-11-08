import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '@/lib/theme';

import { Button } from './ui';

/** How long a closing sheet takes: iOS drops a screen change made while a modal is still going away. */
export const SHEET_CLOSE_MS = 350;

/**
 * A question as a bottom sheet in the app's look (the system alert looks foreign): title, text, cancel / confirm.
 * Without `confirm` it only tells something and has one button. Change the content instead of opening a second
 * sheet right after this one: iOS can't present a modal while another is still closing.
 */
export function ConfirmSheet({
  visible,
  title,
  lines,
  confirm,
  cancel,
  danger = false,
  children,
  onCancel,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  lines: string[];
  confirm?: string;
  /** the cancel button's text, when "Cancel" does not fit the question */
  cancel?: string;
  danger?: boolean;
  /** an option under the text, like a switch */
  children?: ReactNode;
  /** the cancel button does something of its own; the backdrop still only closes the sheet */
  onCancel?: () => void;
  onConfirm?: () => void;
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
        {/* a long summary (an import) scrolls; the buttons stay */}
        {lines.length > 0 && (
          <ScrollView style={s.lines} contentContainerStyle={{ gap: 6 }}>
            {lines.map((line, i) => (
              <Text key={i} style={s.text}>
                {line}
              </Text>
            ))}
          </ScrollView>
        )}
        {children}
        <View style={s.buttons}>
          <Button title={cancel ?? (confirm ? t('common.cancel') : t('common.ok'))} onPress={onCancel ?? onClose} style={s.button} />
          {confirm && <Button title={confirm} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} style={s.button} />}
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
    lines: { maxHeight: 420, flexGrow: 0 },
    text: { ...t.body, color: c.muted },
    buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
    button: { flex: 1 },
  }),
);
