// The OFD page of a receipt that is shown only after a «я не робот» check (ofd1.kz, Транстелеком).
// The user passes the check here; the page puts the receipt into #ticket_container, a script in the
// page sends that block back and it is saved like any receipt. The app does not touch the check
// itself (DECISIONS «ОФД Транстелеком: чек через страницу с проверкой»).
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { lookupProducts } from '@/db/catalogLookup';
import { getTransaction, saveReceiptPage } from '@/db/repo';
import { errorText } from '@/lib/errors';
import { needsPage, pageUrl, parseQrUrl } from '@/lib/ofd';
import { makeStyles, usePalette } from '@/lib/theme';

/** Sends the receipt block once the page has put it on screen (after the check). */
const WATCH_RECEIPT = `(function () {
  var sent = false;
  function check() {
    if (sent || !document.body) return;
    var el = document.getElementById('ticket_container') || document.body;
    var html = el.innerHTML;
    if (html.indexOf('ready_ticket__items_list') < 0 || html.indexOf('ticket_total') < 0) return;
    sent = true;
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'receipt', html: html }));
  }
  new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true });
  check();
})();
true;`;

/** The OFD page and the check it embeds; links elsewhere (the OFD's home page, ads) stay closed. */
const ALLOWED = /^(https:\/\/([a-z0-9-]+\.)*(ofd1\.kz|google\.com|gstatic\.com|recaptcha\.net)([/?#]|$)|about:|data:|blob:)/i;

type State = { kind: 'page' } | { kind: 'saving' } | { kind: 'failed'; text: string } | { kind: 'loadFailed' };

export default function ReceiptPageScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const web = useRef<WebView<object>>(null);
  const [state, setState] = useState<State>({ kind: 'page' });
  const [loading, setLoading] = useState(true);
  const tx = getTransaction(id);
  // the screen checks the link itself, not only the screen that leads here: the route also opens by a link of
  // the app, for any operation with a QR (RP1). Only an OFD with a page, and a start address the WebView allows
  const url = (() => {
    if (!tx?.qrUrl) return null;
    try {
      const page = pageUrl({ url: tx.qrUrl });
      return needsPage(parseQrUrl(tx.qrUrl)) && ALLOWED.test(page) ? page : null;
    } catch {
      return null;
    }
  })();

  const onMessage = (e: WebViewMessageEvent) => {
    let html: string | undefined;
    try {
      const msg = JSON.parse(e.nativeEvent.data) as { type?: string; html?: unknown };
      if (msg.type === 'receipt' && typeof msg.html === 'string') html = msg.html;
    } catch {
      return;
    }
    if (!html) return;
    setState({ kind: 'saving' });
    const res = saveReceiptPage(id, html);
    if (!res.ok) return setState({ kind: 'failed', text: t('receiptPage.failed', { error: errorText(t, res.error) }) });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // what the new items are: asked in the background, their categories update a moment later
    lookupProducts();
    router.back();
  };

  const reload = () => {
    setState({ kind: 'page' });
    web.current?.reload();
  };

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: t('receiptPage.title') }} />
      {!url ? (
        <View style={s.problem}>
          <Text style={s.problemText}>{t('receiptPage.noPage')}</Text>
          <Button title={t('common.back')} onPress={() => router.back()} />
        </View>
      ) : state.kind === 'page' || state.kind === 'saving' ? (
        <View style={s.hint}>
          {state.kind === 'saving' ? <ActivityIndicator color={c.accent} /> : <Icon name="check" size={18} color={c.muted} />}
          <Text style={s.hintText}>{state.kind === 'saving' ? t('receiptPage.saved') : t('receiptPage.hint')}</Text>
        </View>
      ) : (
        <View style={s.problem}>
          <Text style={s.problemText}>{state.kind === 'failed' ? state.text : t('receiptPage.loadFailed')}</Text>
          {state.kind === 'loadFailed' && <Button title={t('receiptPage.reload')} icon="refresh" onPress={reload} />}
        </View>
      )}
      {url && (
        <View style={s.web}>
          {/* the package's class typing defaults its extra props to undefined, which makes every prop never */}
          <WebView<object>
            ref={web}
            source={{ uri: url }}
            injectedJavaScript={WATCH_RECEIPT}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={(r) => ALLOWED.test(r.url)}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={() => setState({ kind: 'loadFailed' })}
            onHttpError={(e) => e.nativeEvent.statusCode >= 500 && setState({ kind: 'loadFailed' })}
            domStorageEnabled
            // cookies are kept: with them the check usually passes with one tap, without — pictures every time
            setSupportMultipleWindows={false}
            style={s.webView}
          />
          {loading && (
            <View style={s.loading} pointerEvents="none">
              <ActivityIndicator color={c.accent} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    hint: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
    hintText: { ...t.footnote, color: c.muted, flexShrink: 1 },
    problem: { padding: 16, gap: 10 },
    problemText: { ...t.subhead, color: c.warning },
    web: { flex: 1 },
    webView: { flex: 1, backgroundColor: c.bg },
    loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  }),
);
