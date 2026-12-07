import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, BackHandler, Modal, StyleSheet, Text, View } from 'react-native';

import { askUnlock, needsUnlockAgain } from '@/lib/appLock';
import { getSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { ReceiptGlyph } from './ReceiptIcon';
import { Button } from './ui';

/**
 * Covers the app until the system prompt passes, when entry by fingerprint is on: at start and back from more
 * than 5 minutes in the background. A Modal, so it also covers sheets and dialogs left open. Only the logo
 * shows behind the prompt; after a cancel — the button to ask again.
 */
export function AppLock() {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const [locked, setLocked] = useState(() => getSettings().appLock);
  const [failed, setFailed] = useState(false);
  // the listener below reads it; set together with the state
  const lockedRef = useRef(locked);
  const asking = useRef(false);
  const backgroundAt = useRef<number | null>(null);

  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    const r = await askUnlock(t('lock.prompt'), t('common.cancel'));
    asking.current = false;
    setFailed(r === 'failed');
    if (r !== 'failed') {
      lockedRef.current = false;
      setLocked(false);
    }
  };

  // locked at start: ask right away
  useEffect(() => {
    if (lockedRef.current) ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at start
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      // the PIN fallback is a screen of its own: going there is not leaving the app
      if (state === 'background' && !asking.current) backgroundAt.current = Date.now();
      if (state !== 'active') return;
      const away = backgroundAt.current;
      backgroundAt.current = null;
      if (!getSettings().appLock) return;
      if (lockedRef.current) {
        if (!asking.current) ask();
      } else if (needsUnlockAgain(away, Date.now())) {
        lockedRef.current = true;
        setLocked(true);
        ask();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one listener for the app's life
  }, []);

  return (
    <Modal visible={locked} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => BackHandler.exitApp()}>
      <View style={s.screen}>
        <ReceiptGlyph size={72} color={c.text} />
        <Text style={s.title}>QRych</Text>
        {failed && <Button title={t('lock.unlock')} variant="primary" onPress={ask} style={s.button} />}
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
    title: { ...t.largeTitle, color: c.text },
    button: { alignSelf: 'stretch', marginTop: 24 },
  }),
);
