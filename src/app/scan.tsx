import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { RunningCorners } from '@/components/RunningCorners';
import { Tap } from '@/components/Tap';
import { Button } from '@/components/ui';
import { lookupProducts } from '@/db/catalogLookup';
import { type DemoScan, saveDemoScan } from '@/db/demo';
import { checkReceipt } from '@/db/receiptChecks';
import { getTransaction, saveReceiptFromQr } from '@/db/repo';
import { useLocale } from '@/i18n';
import { formatDateTime, toLocalIso } from '@/lib/dates';
import { thrownText } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { OfdError, parseQrUrl } from '@/lib/ofd';
import { addScanLog } from '@/lib/scanLog';
import { usePalette } from '@/lib/theme';
import { TYPOGRAPHY } from '@/lib/typography';


/**
 * Colors over the camera picture: always white on dark, whatever the theme — the palette's light theme
 * would put dark text on a dark picture. Named here, the one place they live (C2 of the 2026-11-10 audit).
 */
/* eslint-disable no-restricted-syntax -- the camera colors, named once: see above */
const CAMERA = {
  bg: '#000',
  fg: '#fff',
  /** an icon on the white «on» torch button */
  onLight: '#111',
  /** the dimmed picture around the frame */
  dim: 'rgba(0,0,0,0.5)',
  button: 'rgba(0,0,0,0.45)',
  pill: 'rgba(0,0,0,0.55)',
  /** a lighter pill: «попробовать ещё раз», «ввести вручную» */
  ghost: 'rgba(255,255,255,0.18)',
};
/* eslint-enable no-restricted-syntax */
const FRAME = 260;
const CORNER = 36;
const RADIUS = 20;
/** the frame sits above the centre, where a receipt is held in one hand */
const LIFT = 120;

/** Longest wait on the camera for OFD after a receipt is read; then the receipt screen takes over. */
const OFD_WAIT_MS = 1500;
/** Shortest time the «caught» state stays on screen. */
const FOUND_MIN_MS = 700;
/** A receipt of an OFD the app cannot ask: two lines to read before the screen changes. */
const UNSUPPORTED_MS = 2000;
// no code for this long: the light was offered at 5 s, now the way around — typing it in (DECISIONS 2026-11-17)
const MANUAL_AFTER_MS = 10_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Phase = 'opening' | 'scanning' | 'success' | 'error';

export default function ScanScreen() {
  const { demo } = useLocalSearchParams<{ demo?: DemoScan }>();
  const demoStarted = useRef(false);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const c = usePalette();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  // back from the phone's settings: the camera opens by itself if access was turned on there
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);
  const [phase, setPhase] = useState<Phase>('opening');
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState<string>();
  const loc = useLocale();
  // the receipt just read, from its QR: shown while the camera holds on to it
  const [found, setFound] = useState<{ id: number; total: number; occurredAt: string; duplicate: boolean; host?: string }>();
  // saved, but its OFD cannot be asked: yellow, «!», not the green of a receipt that will load
  const partly = !!found?.host;
  // onBarcodeScanned fires many times per second; a ref blocks re-entry before state updates land
  const locked = useRef(false);
  // a code that is not a receipt stays in view: complain once, not every 1.5 s
  const lastForeign = useRef<string | null>(null);
  // that code was refused: its message stays until another code is read or the user asks to try it again
  const [rejected, setRejected] = useState(false);
  // no code read for a while (crumpled or faint print): a hint, and the torch asks to be tried
  const [stuck, setStuck] = useState(false);
  // typing it in, offered only when scanning is not working out: long without a code, or a receipt that would not save;
  // once offered, it stays for the visit
  const [offerManual, setOfferManual] = useState(false);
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
    } else if (phase === 'success') {
      cancelAnimation(pulse);
      // the frame closes in a little on the receipt and eases back, never past its own size (no spring)
      pulse.set(
        withSequence(
          withTiming(0.92, { duration: 180, easing: Easing.out(Easing.cubic) }),
          withTiming(1, { duration: 360, easing: Easing.inOut(Easing.cubic) }),
        ),
      );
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
    const hint = setTimeout(() => setStuck(true), 5000);
    const manual = setTimeout(() => setOfferManual(true), MANUAL_AFTER_MS);
    return () => {
      clearTimeout(hint);
      clearTimeout(manual);
    };
  }, [phase]);

  // it slides in with a light tap in the hand: something new to try, not an alarm
  useEffect(() => {
    if (offerManual) Haptics.selectionAsync();
  }, [offerManual]);

  const handle = async (data: string, demoKind?: DemoScan) => {
    if (locked.current || data === lastForeign.current) return;
    locked.current = true;
    setMessage(undefined);
    setRejected(false);
    const v = visit.current;
    const readAt = performance.now();
    try {
      // a foreign code throws here, before any signal that a receipt was read
      // the camera's job is done the moment the code is read: the purchase is saved from the QR right away,
      // waiting for OFD belongs to the receipt screen (DECISIONS «Скан: камера — только „поймал“»)
      const { q, saved } = demoKind ? saveDemoScan(demoKind) : { q: parseQrUrl(data), saved: saveReceiptFromQr(data) };
      setFound({
        id: saved.id,
        total: q.total,
        occurredAt: q.occurredAt,
        duplicate: saved.status === 'duplicate',
        host: saved.unsupported ? q.host : undefined,
      });
      setPhase('success');
      Haptics.notificationAsync(saved.unsupported ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success);

      const log = (result: 'saved' | 'pending' | 'duplicate', error?: string) => {
        v.logged = true;
        addScanLog({
          at: toLocalIso(new Date()),
          cameraMs: v.cameraAt ? Math.round(v.cameraAt - v.start) : undefined,
          findMs: v.cameraAt ? Math.round(readAt - v.cameraAt) : undefined,
          ofdMs: Math.round(performance.now() - readAt),
          result,
          error,
          foreign: v.foreign,
          torch: v.torch,
        });
      };

      let notice: string | undefined;
      if (saved.status === 'duplicate') {
        log('duplicate');
        notice = 'duplicate';
      } else if (saved.needsPage) {
        // a receipt shown only on its OFD page: the receipt screen opens that page right away
        log('pending', 'needsPage');
        notice = 'needsPage';
      } else if (saved.unsupported) {
        // nobody to ask: the two lines stay long enough to be read
        log('pending', 'unsupportedHost');
        await wait(UNSUPPORTED_MS);
      } else {
        // OFD often answers in a second or two: wait that long so the receipt opens complete, not as placeholders;
        // the check goes on after the screen changes, the receipt screen shows it running
        const check = checkReceipt(saved.id, { quiet: true }).then(
          (ok) => {
            log(ok ? 'saved' : 'pending', ok ? undefined : (getTransaction(saved.id)?.lastError ?? undefined));
            // what the new items are: asked in the background, their categories update a moment later
            if (ok) lookupProducts();
          },
          () => log('pending'),
        );
        await Promise.race([check, wait(OFD_WAIT_MS)]);
      }
      // the «caught» moment registers before the screen changes, however fast OFD was
      await wait(Math.max(0, FOUND_MIN_MS - (performance.now() - readAt)));
      // left meanwhile: the receipt is saved and waits in the list, no screen jumps in
      if (alive.current) router.replace({ pathname: '/transaction/[id]', params: { id: saved.id, notice } });
    } catch (e) {
      if (!alive.current) return;
      // a code that is not a receipt is «не тот код»; anything else is a failure to save a real receipt (S1):
      // the code is not remembered as rejected, so the same receipt can be scanned again right away
      const foreign = e instanceof OfdError;
      if (foreign) {
        v.foreign += 1;
        lastForeign.current = data;
      } else {
        v.logged = true;
        addScanLog({ at: toLocalIso(new Date()), result: 'failed', error: e instanceof Error ? e.message : String(e), foreign: v.foreign, torch: v.torch });
      }
      setMessage(foreign ? thrownText(t, e) : t('scan.saveFailed'));
      setRejected(foreign);
      // a wrong code is fixed by aiming at the receipt's; a receipt that would not save can be typed in
      if (!foreign) setOfferManual(true);
      setPhase('error');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      // let the user move the camera away from a wrong code before trying again
      setTimeout(() => {
        locked.current = false;
        setPhase('scanning');
      }, 1500);
    }
  };

  // QRych Dev, «scan for pretend» from settings: a receipt is «read» a moment after the camera opens
  useEffect(() => {
    if (!__DEV__ || !demo || phase !== 'scanning' || demoStarted.current) return;
    demoStarted.current = true;
    const timer = setTimeout(() => handle('', demo), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, phase]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));
  const frameStyle = useAnimatedStyle(() => ({
    opacity: frameIn.get(),
    transform: [{ translateX: shake.get() }, { scale: (1.25 - 0.25 * frameIn.get()) * pulse.get() }],
  }));

  const cornerColor = phase === 'success' ? (partly ? c.warning : c.income) : phase === 'error' ? c.warning : CAMERA.fg;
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
              {/* still on the camera: its wait for OFD is too short to see the light run (Артём, 2026-11-09) */}
              <RunningCorners size={FRAME} arm={CORNER} thickness={4} radius={RADIUS} color={cornerColor} running={false} />
              {phase === 'success' && (
                <Animated.View entering={FadeIn.duration(220)} style={s.caught}>
                  <Icon name={partly ? 'warning' : 'check'} size={44} color={partly ? c.warning : c.income} />
                </Animated.View>
              )}
            </Animated.View>
          </View>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: CAMERA.bg }, coverStyle]} pointerEvents="none" />
        </>
      ) : (
        <View style={s.permission}>
          {/* refused for good (twice on Android, once on iOS): the system no longer asks, only its settings can turn it on */}
          <Text style={s.text}>{t(permission?.canAskAgain === false ? 'scan.permissionDenied' : 'scan.permission')}</Text>
          {permission && (
            <Button
              title={t(permission.canAskAgain ? 'scan.allow' : 'scan.openSettings')}
              variant="primary"
              onPress={permission.canAskAgain ? requestPermission : () => Linking.openSettings()}
              style={{ marginTop: 16 }}
            />
          )}
        </View>
      )}

      <View style={[s.topBar, { top: insets.top + 8 }]}>
        <RoundButton onPress={() => router.back()} label={t('scan.close')}>
          <Icon name="close" size={24} color={CAMERA.fg} />
        </RoundButton>
      </View>

      <Animated.View
        entering={FadeInDown.delay(200).duration(350)}
        style={[s.bottom, { paddingBottom: insets.bottom + 56 }]}>
        <View style={s.pill}>
          {phase === 'success' && <Icon name={partly ? 'warning' : 'check'} size={20} color={partly ? c.warning : c.income} />}
          <Text style={[s.text, showRejected && { color: c.warning }]}>
            {phase === 'success' && found
              ? found.host
                ? [t('scan.foundUnsupported', { total: formatMoney(found.total) }), t('scan.unsupportedOfd', { host: found.host })].join('\n')
                : t(found.duplicate ? 'scan.foundDuplicate' : 'scan.found', {
                    total: formatMoney(found.total),
                    time: formatDateTime(found.occurredAt, loc),
                  })
              : showRejected
                ? message
                : scanning
                  ? t(stuck ? 'scan.stuckHint' : 'scan.hint')
                  : ''}
          </Text>
        </View>
        {rejected && scanning && (
          <Animated.View entering={FadeInDown.duration(300)}>
            <Tap onPress={retry} hitSlop={8} style={[s.pill, s.manual]}>
              <Text style={s.text}>{t('scan.retry')}</Text>
            </Tap>
          </Animated.View>
        )}
        {/* not in the bar: always there it only distracted; it comes when scanning is not working out, as a pill
            with words — a different call from the torch's ring (Artyom, 2026-11-17) */}
        {offerManual && phase !== 'success' && (
          <Animated.View entering={FadeInDown.duration(300)}>
            <Tap onPress={() => router.replace('/add')} hitSlop={8} scaleTo={0.96} accessibilityRole="button" style={[s.pill, s.manual]}>
              <Icon name="keyboard" size={20} color={CAMERA.fg} />
              <Text style={s.text}>{t('scan.manual')}</Text>
            </Tap>
          </Animated.View>
        )}
        {/* one dark bar of icon buttons, as in the system scanners; the words are for screen readers */}
        <View style={s.bar}>
          {permission?.granted && (
            <RoundButton onPress={() => setTorch((v) => !v)} label={t('scan.torch')} active={torch} nudge={stuck && !torch} flat>
              <Icon name={torch ? 'flashOn' : 'flashOff'} size={24} color={torch ? CAMERA.onLight : CAMERA.fg} />
            </RoundButton>
          )}
        </View>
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
      <Path d={`M0 0H${width}V${height}H0Z${hole}`} fill={CAMERA.dim} fillRule="evenodd" />
    </Svg>
  );
}

function RoundButton({
  children,
  onPress,
  label,
  active,
  nudge,
  flat,
}: {
  children: React.ReactNode;
  onPress: () => void;
  label: string;
  active?: boolean;
  /** draws attention: the torch while a code is not found */
  nudge?: boolean;
  /** in the bottom bar: no circle of its own, the bar is the background */
  flat?: boolean;
}) {
  return (
    <Tap onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.9} style={[s.round, flat && s.flat, active && { backgroundColor: CAMERA.fg }, nudge && s.nudge]}>
      {children}
    </Tap>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CAMERA.bg },
  permission: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME, height: FRAME },
  caught: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: CAMERA.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudge: { borderWidth: 2, borderColor: CAMERA.fg },
  flat: { backgroundColor: 'transparent', width: 52, height: 52, borderRadius: 26 },
  bottom: { position: 'absolute', left: 24, right: 24, bottom: 0, alignItems: 'center', gap: 12 },
  bar: { flexDirection: 'row', gap: 8, padding: 6, borderRadius: 30, backgroundColor: CAMERA.pill, marginTop: 8 },
  manual: { backgroundColor: CAMERA.ghost },
  pill: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: CAMERA.pill,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 12,
    minHeight: 46,
  },
  // the type scale's callout, white over the camera
  text: { ...TYPOGRAPHY.callout, color: CAMERA.fg, textAlign: 'center', flexShrink: 1 },
});
