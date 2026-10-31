import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { addReceiptFromQr } from '@/db/repo';
import { thrownText } from '@/lib/errors';
import { usePalette } from '@/lib/theme';

const FRAME = 260;

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const c = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState<string>();
  // onBarcodeScanned fires many times per second; a ref blocks re-entry before state updates land
  const locked = useRef(false);

  const handle = async (data: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      const res = await addReceiptFromQr(data);
      router.replace({ pathname: '/transaction/[id]', params: { id: res.id, notice: res.status } });
    } catch (e) {
      setMessage(thrownText(t, e));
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
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={busy ? undefined : ({ data }) => handle(data)}
        />
      ) : (
        <View style={s.center}>
          <Text style={s.text}>{t('scan.permission')}</Text>
          {permission && <Button title={t('scan.allow')} variant="primary" onPress={requestPermission} style={{ marginTop: 16 }} />}
        </View>
      )}

      {permission?.granted && (
        <View style={s.frameWrap} pointerEvents="none">
          <View style={s.frame}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
              <View key={corner} style={[s.corner, s[corner], { borderColor: message ? c.warning : '#fff' }]} />
            ))}
          </View>
        </View>
      )}

      <View style={[s.topBar, { top: insets.top + 8 }]}>
        <RoundButton onPress={() => router.back()} label="close">
          <Icon name="close" size={24} color="#fff" />
        </RoundButton>
        {permission?.granted && (
          <RoundButton onPress={() => setTorch((v) => !v)} label="torch" active={torch}>
            <Icon name={torch ? 'flashOn' : 'flashOff'} size={24} color={torch ? '#111' : '#fff'} />
          </RoundButton>
        )}
      </View>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 32 }]}>
        <View style={s.pill}>
          {busy && <ActivityIndicator color="#fff" />}
          <Text style={[s.text, message && { color: c.warning }]}>
            {busy ? t('scan.loading') : (message ?? t('scan.hint'))}
          </Text>
        </View>
      </View>
    </View>
  );
}

function RoundButton({
  children,
  onPress,
  label,
  active,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  active?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityLabel={label}
      style={({ pressed }) => [s.round, active && { backgroundColor: '#fff' }, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  );
}

const CORNER = 36;
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  frameWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME, height: FRAME },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 20 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 20 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 20 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 20 },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { position: 'absolute', left: 24, right: 24, bottom: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  text: { color: '#fff', fontSize: 15, textAlign: 'center', flexShrink: 1 },
});
