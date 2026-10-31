import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { addReceiptFromQr } from '@/db/repo';
import { colors } from '@/lib/theme';

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [link, setLink] = useState('');
  // onBarcodeScanned fires many times per second; a ref blocks re-entry before state updates land
  const locked = useRef(false);

  const handle = async (data: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      const res = await addReceiptFromQr(data);
      router.replace({
        pathname: '/transaction/[id]',
        params: { id: res.id, notice: res.status },
      });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
      setBusy(false);
      // let the user move the camera away from a wrong code before trying again
      setTimeout(() => (locked.current = false), 1500);
    }
  };

  return (
    <View style={s.screen}>
      {permission?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={busy ? undefined : ({ data }) => handle(data)}
        />
      ) : (
        <View style={s.center}>
          <Text style={s.text}>Нужен доступ к камере, чтобы сканировать QR-код чека.</Text>
          {permission && <Button title="Разрешить" onPress={requestPermission} style={{ marginTop: 16 }} />}
        </View>
      )}

      {permission?.granted && <View style={s.frame} pointerEvents="none" />}

      <Pressable style={[s.close, { top: insets.top + 8 }]} onPress={() => router.back()} hitSlop={12}>
        <Text style={s.closeText}>✕</Text>
      </Pressable>

      <KeyboardAvoidingView behavior="padding" style={[s.bottom, { paddingBottom: insets.bottom + 16 }]}>
        {busy ? (
          <View style={s.status}>
            <ActivityIndicator color={colors.accent} />
            <Text style={s.text}>Загружаю чек…</Text>
          </View>
        ) : (
          <Text style={[s.text, message && { color: colors.warning }]}>
            {message ?? 'Наведи камеру на QR-код чека'}
          </Text>
        )}
        <View style={s.linkRow}>
          <TextInput
            value={link}
            onChangeText={setLink}
            placeholder="или вставь ссылку из QR"
            placeholderTextColor={colors.muted}
            style={s.input}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => link && handle(link)}
          />
          <Button title="OK" disabled={!link || busy} onPress={() => handle(link)} style={{ paddingVertical: 10 }} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '25%',
    width: 260,
    height: 260,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.8)',
    borderRadius: 24,
  },
  close: {
    position: 'absolute',
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#fff', fontSize: 20 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    gap: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  status: { flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center' },
  text: { color: '#fff', fontSize: 16, textAlign: 'center' },
  linkRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});
