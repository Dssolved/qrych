import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { addReceiptFromQr } from '@/db/repo';
import { thrownText } from '@/lib/errors';
import { usePalette, useTypography } from '@/lib/theme';

const FRAME = 260;
const CORNER = 36;

type Phase = 'opening' | 'scanning' | 'loading' | 'success' | 'error';

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const c = usePalette();
  const type = useTypography();
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>('opening');
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState<string>();
  // onBarcodeScanned fires many times per second; a ref blocks re-entry before state updates land
  const locked = useRef(false);
  const camera = useRef<CameraView>(null);
  // the loading pill says what's going on: fetching the receipt or looking at a photo
  const [searching, setSearching] = useState(false);

  const cover = useSharedValue(1); // black cover over the camera until it delivers frames
  const frameIn = useSharedValue(0); // 0 -> 1: corners fly in
  const pulse = useSharedValue(1); // frame scale while loading / on success
  const shake = useSharedValue(0);
  const line = useSharedValue(0); // scan line position 0..1
  const lineOpacity = useSharedValue(0);

  useEffect(() => {
    if (phase === 'scanning') {
      lineOpacity.set(withTiming(1, { duration: 250 }));
      line.set(0);
      line.set(withRepeat(withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.sin) }), -1, true));
      pulse.set(withSpring(1));
    } else if (phase === 'loading') {
      lineOpacity.set(withTiming(0, { duration: 150 }));
      cancelAnimation(line);
      pulse.set(withRepeat(withTiming(0.96, { duration: 500, easing: Easing.inOut(Easing.quad) }), -1, true));
    } else if (phase === 'success') {
      cancelAnimation(pulse);
      pulse.set(withSequence(withTiming(0.88, { duration: 140 }), withSpring(1, { damping: 12 })));
    } else if (phase === 'error') {
      cancelAnimation(pulse);
      pulse.set(withSpring(1));
      shake.set(
        withSequence(
          withTiming(-12, { duration: 50 }),
          withTiming(12, { duration: 60 }),
          withTiming(-8, { duration: 60 }),
          withTiming(8, { duration: 60 }),
          withTiming(0, { duration: 50 }),
        ),
      );
    }
  }, [phase, line, lineOpacity, pulse, shake]);

  const onCameraReady = () => {
    cover.set(withTiming(0, { duration: 350 }));
    frameIn.set(withDelay(120, withSpring(1, { damping: 16, stiffness: 140 })));
    setPhase('scanning');
  };

  const handle = async (data: string) => {
    if (locked.current) return;
    locked.current = true;
    setPhase('loading');
    setMessage(undefined);
    try {
      const res = await addReceiptFromQr(data);
      setPhase('success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // let the success state register before the screen changes
      setTimeout(() => router.replace({ pathname: '/transaction/[id]', params: { id: res.id, notice: res.status } }), 320);
    } catch (e) {
      fail(thrownText(t, e));
    }
  };

  const fail = (text: string) => {
    setMessage(text);
    setPhase('error');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    // let the user move the camera away from a wrong code before trying again
    setTimeout(() => {
      locked.current = false;
      setPhase('scanning');
    }, 1500);
  };

  // A still photo is full resolution with a proper focus: small or faded codes the live preview misses
  // are often readable on it. The same path reads a picture from the gallery.
  const scanImage = async (getUri: () => Promise<string | undefined>) => {
    if (locked.current) return;
    locked.current = true;
    try {
      const uri = await getUri();
      if (!uri) {
        locked.current = false;
        return;
      }
      setSearching(true);
      setPhase('loading');
      const [found] = await scanFromURLAsync(uri, ['qr']);
      setSearching(false);
      if (!found) return fail(t('scan.notFound'));
      locked.current = false;
      await handle(found.data);
    } catch (e) {
      setSearching(false);
      fail(thrownText(t, e));
    }
  };

  const takePhoto = () => scanImage(async () => (await camera.current?.takePictureAsync({ quality: 1 }))?.uri);
  const pickPhoto = () =>
    scanImage(async () => {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      return res.canceled ? undefined : res.assets[0]?.uri;
    });

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));
  const frameStyle = useAnimatedStyle(() => ({
    opacity: frameIn.get(),
    transform: [{ translateX: shake.get() }, { scale: (1.25 - 0.25 * frameIn.get()) * pulse.get() }],
  }));
  const lineStyle = useAnimatedStyle(() => ({
    opacity: lineOpacity.get(),
    transform: [{ translateY: 12 + line.get() * (FRAME - 24) }],
  }));

  const cornerColor = phase === 'success' ? c.income : phase === 'error' ? c.warning : '#fff';
  const scanning = phase === 'scanning' || phase === 'opening';

  return (
    <View style={s.screen}>
      {permission?.granted ? (
        <>
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onCameraReady={onCameraReady}
            onBarcodeScanned={phase === 'scanning' ? ({ data }) => handle(data) : undefined}
          />
          {/* dim everything except the frame */}
          <View style={s.mask} pointerEvents="none">
            <View style={s.dim} />
            <View style={{ flexDirection: 'row', height: FRAME }}>
              <View style={s.dim} />
              <View style={{ width: FRAME }} />
              <View style={s.dim} />
            </View>
            <View style={s.dim} />
          </View>
          <View style={s.center} pointerEvents="none">
            <Animated.View style={[s.frame, frameStyle]}>
              <Animated.View style={[s.line, lineStyle]}>
                <View style={[s.lineGlow, { backgroundColor: c.accent }]} />
                <View style={[s.lineCore, { backgroundColor: c.accent }]} />
              </Animated.View>
              {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                <View key={corner} style={[s.corner, s[corner], { borderColor: cornerColor }]} />
              ))}
            </Animated.View>
          </View>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, coverStyle]} pointerEvents="none" />
        </>
      ) : (
        <View style={s.permission}>
          <Text style={[s.text, { fontFamily: type.family }]}>{t('scan.permission')}</Text>
          {permission && <Button title={t('scan.allow')} variant="primary" onPress={requestPermission} style={{ marginTop: 16 }} />}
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

      <Animated.View
        entering={FadeInDown.delay(200).duration(350)}
        style={[s.bottom, { paddingBottom: insets.bottom + 32 }]}>
        <View style={s.pill}>
          {phase === 'loading' && <ActivityIndicator color="#fff" />}
          {phase === 'success' && <Icon name="check" size={20} color={c.income} />}
          <Text style={[s.text, { fontFamily: type.family }, phase === 'error' && { color: c.warning }]}>
            {phase === 'loading'
              ? searching
                ? t('scan.searching')
                : t('scan.loading')
              : phase === 'error'
                ? message
                : scanning
                  ? t('scan.hint')
                  : ''}
          </Text>
        </View>
        {permission?.granted && (
          <View style={s.actions}>
            <RoundButton onPress={pickPhoto} label={t('scan.gallery')}>
              <Icon name="gallery" size={24} color="#fff" />
            </RoundButton>
            <Pressable
              onPress={takePhoto}
              disabled={phase !== 'scanning'}
              accessibilityLabel={t('scan.photo')}
              style={({ pressed }) => [s.shutter, (pressed || phase !== 'scanning') && { opacity: 0.6 }]}>
              <Icon name="camera" size={28} color="#111" />
            </Pressable>
            {/* keeps the shutter centered */}
            <View style={{ width: 48 }} />
          </View>
        )}
      </Animated.View>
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

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  permission: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  mask: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME, height: FRAME },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 20 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 20 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 20 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 20 },
  line: { position: 'absolute', left: 16, right: 16, top: 0, height: 2, justifyContent: 'center' },
  lineCore: { height: 2, borderRadius: 1, opacity: 0.95 },
  lineGlow: { position: 'absolute', left: 0, right: 0, height: 18, top: -8, borderRadius: 9, opacity: 0.18 },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { position: 'absolute', left: 24, right: 24, bottom: 0, alignItems: 'center', gap: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 16 },
  shutter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  pill: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 12,
    minHeight: 46,
  },
  text: { color: '#fff', fontSize: 15, textAlign: 'center', flexShrink: 1 },
});
