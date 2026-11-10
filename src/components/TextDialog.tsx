import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type KeyboardTypeOptions, Modal, StyleSheet, Text, TextInput, View } from 'react-native';

import { makeStyles, usePalette } from '@/lib/theme';

import { Button, Card } from './ui';

/** Asks for one line of text. A small modal of our own: Alert.prompt is iOS-only. */
export function TextDialog({
  title,
  hint,
  initial = '',
  keyboardType,
  onSave,
  onClose,
}: {
  title: string;
  hint?: string;
  initial?: string;
  keyboardType?: KeyboardTypeOptions;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [value, setValue] = useState(initial);
  // autoFocus inside a Modal focuses before its window can take the keyboard on Android, and a later focus()
  // on a focused field does nothing: the field is focused once the dialog is shown
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const focusSoon = () => {
    setTimeout(() => input.current?.focus(), 100);
  };
  const save = () => {
    onSave(value);
    onClose();
  };
  return (
    <Modal transparent animationType="fade" statusBarTranslucent onRequestClose={onClose} onShow={focusSoon}>
      <View style={s.backdrop}>
        <Card style={{ width: '86%', gap: 12 }}>
          <Text style={s.title}>{title}</Text>
          {hint && <Text style={s.hint}>{hint}</Text>}
          <TextInput ref={input} value={value} onChangeText={setValue} onSubmitEditing={save} selectTextOnFocus keyboardType={keyboardType} returnKeyType="done" style={s.input} placeholderTextColor={c.faint} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
            <Button title={t('common.save')} variant="primary" onPress={save} style={{ flex: 1 }} />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', alignItems: 'center' },
    title: { ...t.title, color: c.text },
    hint: { ...t.footnote, color: c.muted },
    input: { ...t.body, backgroundColor: c.bg, color: c.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  }),
);
