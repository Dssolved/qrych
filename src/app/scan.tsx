import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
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
import { lookupProducts } from '@/db/catalogLookup';
import { addReceiptFromQr } from '@/db/repo';
import { toLocalIso } from '@/lib/dates';
import { thrownText } from '@/lib/errors';
import { parseQrUrl } from '@/lib/ofd';
import { addScanLog } from '@/lib/scanLog';
import { usePalette, useTypography } from '@/lib/theme';

const FRAME = 260;
const CORNER = 36;
const RADIUS = 20;
/** the frame sits above the centre, where a receipt is held in one hand */
const LIFT = 120;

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
  // a code that is not a receipt stays in view: complain once, not every 1.5 s
  const lastForeign = useRef<string | null>(null);
  // that code was refused: its message stays until another code is read or the user asks to try it again
  const [rejected, setRejected] = useState(false);
  // no code read for a while (crumpled or faint print): 1 — a hint, 2 — also a way out to manual entry
  const [stuck, setStuck] = useState<0 | 1 | 2>(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // timings of this visit for the scan log; a visit without a receipt is logged on close
  const visit = useRef({ start: 0, cameraAt: 0, foreign: 0, torch: false, logged: false });

  // the screen is still open: a receipt that finishes loading after it closed opens nothing
  const alive = useRef(true);

  useEffect(() => {
    const v = visit.current;
    v.start = performance.now();
    alive.current = true;
    return () => {
      alive.current = false;
      if (v.logged) return;
      addScanLog({
        at: toLocalIso(new Date()),
        cameraMs: v.cameraAt ? Math.round(v.cameraAt - v.start) : undefined,
        totalMs: Math.round(performance.now() - v.start),
        result: 'closed',
        foreign: v.foreign,
        torch: v.torch,
      });
    };
  }, []);

  useEffect(() => {
    if (torch) visit.current.torch = true;
  }, [torch]);

  const cover = useSharedValue(1); // black cover over the camera until it delivers frames
  const frameIn = useSharedValue(0); // 0 -> 1: corners fly in
  const pulse = useSharedValue(1); // frame scale while loading / on success
  const shake = useSharedValue(0);

  useEffect(() => {
    if (phase === 'scanning') {
      pulse.set(withSpring(1));
    } else if (phase === 'loading') {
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
  }, [phase, pulse, shake]);

  const onCameraReady = () => {
    if (!visit.current.cameraAt) visit.current.cameraAt = performance.now();
    cover.set(withTiming(0, { duration: 350 }));
    frameIn.set(withDelay(120, withSpring(1, { damping: 16, stiffness: 140 })));
    setPhase('scanning');
  };

  useEffect(() => {
    if (phase !== 'scanning') return;
    const hint = setTimeout(() => setStuck((v) => (v < 1 ? 1 : v)), 5000);
    const manual = setTimeout(() => setStuck(2), 15000);
    return () => {
      clearTimeout(hint);
      clearTimeout(manual);
    };
  }, [phase]);

  const handle = async (data: string) => {
    if (locked.current || data === lastForeign.current) return;
    locked.current = true;
    setMessage(undefined);
    setRejected(false);
    const v = visit.current;
    const readAt = performance.now();
    try {
      // a foreign code throws here, before any signal that a receipt was read
      parseQrUrl(data);
      // the code is read: say so now, OFD may take seconds on a fresh receipt
      setPhase('loading');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const res = await addReceiptFromQr(data);
      v.logged = true;
      addScanLog({
        at: toLocalIso(new Date()),
        cameraMs: v.cameraAt ? Math.round(v.cameraAt - v.start) : undefined,
        findMs: v.cameraAt ? Math.round(readAt - v.cameraAt) : undefined,
        ofdMs: Math.round(performance.now() - readAt),
        result: res.status,
        error: res.status === 'pending' ? res.error : undefined,
        foreign: v.foreign,
        torch: v.torch,
      });
      // what the new items are: asked in the background, their categories update a moment later
      lookupProducts();
      // left while OFD was answering: the receipt is saved and waits in the list, no screen jumps in
      if (!alive.current) return;
      setPhase('success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // let the success state register before the screen changes
      setTimeout(() => {
        // a receipt shown only on its OFD page: the receipt screen opens that page right away
        const notice = res.status === 'pending' && res.error === 'needsPage' ? 'needsPage' : res.status;
        if (alive.current) router.replace({ pathname: '/transaction/[id]', params: { id: res.id, notice } });
      }, 320);
    } catch (e) {
      if (!alive.current) return;
      v.foreign += 1;
      lastForeign.current = data;
      setMessage(thrownText(t, e));
      setRejected(true);
      setPhase('error');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      // let the user move the camera away from a wrong code before trying again
      setTimeout(() => {
        locked.current = false;
        setPhase('scanning');
      }, 1500);
    }
  };

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));
  const frameStyle = useAnimatedStyle(() => ({
    opacity: frameIn.get(),
    transform: [{ translateX: shake.get() }, { scale: (1.25 - 0.25 * frameIn.get()) * pulse.get() }],
  }));

  const cornerColor = phase === 'success' ? c.income : phase === 'error' ? c.warning : '#fff';
  const scanning = phase === 'scanning' || phase === 'opening';
  const showRejected = phase === 'error' || (scanning && rejected);

  const retry = () => {
    lastForeign.current = null;
    setRejected(false);
    setMessage(undefined);
  };

  return (
    <View style={s.screen} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {permission?.granted ? (
        <>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onCameraReady={onCameraReady}
            // always set: switching it off makes expo-camera rebuild the camera on Android, the preview
            // froze right when a code was read; repeats are stopped by `locked` in handle
            onBarcodeScanned={({ data }) => handle(data)}
          />
          {size.width > 0 && <Dim width={size.width} height={size.height} lift={LIFT} />}
          <View style={[s.center, { paddingBottom: LIFT * 2 }]} pointerEvents="none">
            {/* a guide, not a target: the whole camera image is scanned, small codes are read from afar */}
            <Animated.View style={[s.frame, frameStyle]}>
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
          <RoundButton onPress={() => setTorch((v) => !v)} label="torch" active={torch} nudge={stuck > 0 && !torch}>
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
          <Text style={[s.text, { fontFamily: type.family }, showRejected && { color: c.warning }]}>
            {phase === 'loading'
              ? t('scan.loading')
              : showRejected
                ? message
                : scanning
                  ? t(stuck ? 'scan.stuckHint' : 'scan.hint')
                  : ''}
          </Text>
        </View>
        {rejected && scanning && (
          <Animated.View entering={FadeInDown.duration(300)}>
            <Pressable onPress={retry} hitSlop={8} style={({ pressed }) => [s.pill, s.manual, pressed && { opacity: 0.7 }]}>
              <Text style={[s.text, { fontFamily: type.family }]}>{t('scan.retry')}</Text>
            </Pressable>
          </Animated.View>
        )}
        {stuck === 2 && scanning && !rejected && (
          <Animated.View entering={FadeInDown.duration(300)}>
            <Pressable
              onPress={() => router.replace('/add')}
              hitSlop={8}
              style={({ pressed }) => [s.pill, s.manual, pressed && { opacity: 0.7 }]}>
              <Text style={[s.text, { fontFamily: type.family }]}>{t('scan.manual')}</Text>
            </Pressable>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

/** Darkens the camera around the frame; the hole has the frame's rounded corners. */
function Dim({ width, height, lift }: { width: number; height: number; lift: number }) {
  const x = (width - FRAME) / 2;
  const y = (height - FRAME) / 2 - lift;
  const r = RADIUS;
  const hole =
    `M${x + r} ${y}H${x + FRAME - r}A${r} ${r} 0 0 1 ${x + FRAME} ${y + r}V${y + FRAME - r}` +
    `A${r} ${r} 0 0 1 ${x + FRAME - r} ${y + FRAME}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + FRAME - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path d={`M0 0H${width}V${height}H0Z${hole}`} fill="rgba(0,0,0,0.5)" fillRule="evenodd" />
    </Svg>
  );
}

function RoundButton({
  children,
  onPress,
  label,
  active,
  nudge,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  active?: boolean;
  /** draws attention: the torch while a code is not found */
  nudge?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityLabel={label}
      style={({ pressed }) => [s.round, active && { backgroundColor: '#fff' }, nudge && s.nudge, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  permission: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME, height: FRAME },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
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
  nudge: { borderWidth: 2, borderColor: '#fff' },
  bottom: { position: 'absolute', left: 24, right: 24, bottom: 0, alignItems: 'center', gap: 12 },
  manual: { backgroundColor: 'rgba(255,255,255,0.18)' },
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
