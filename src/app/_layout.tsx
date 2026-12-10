import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { type ErrorBoundaryProps, Stack, ThemeProvider } from 'expo-router';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, View } from 'react-native';

import { AppLock } from '@/components/AppLock';
import { CrashScreen, MigrationFailedScreen } from '@/components/RescueScreen';
import { ResolvedBanner } from '@/components/ResolvedBanner';
import { UndoBanner } from '@/components/UndoBanner';
import { autoBackupIfDue } from '@/db/backupFiles';
import { db } from '@/db/client';
import { checkPending, checkReceipt } from '@/db/receiptChecks';
import { ensureDefaultTags } from '@/lib/defaultTags';
import { lookupProducts } from '@/db/catalogLookup';
import { certificateFailedReceipts, importCollectedNotifications, recleanReceiptItemNames, reparseUnreadReceipts, requeueNowSupported, restoreGroupTagsDraft, reguessReceiptItems, settleSavedReceipts } from '@/db/repo';
import { CategoriesProvider } from '@/hooks/useCategories';
import { useLanguageSync } from '@/i18n';
import { collectorAvailable } from '@/lib/kaspiNotifications';
import { autoRecordPushes } from '@/db/inbox';
import { useSettings } from '@/lib/settings';
import { setRootHeight } from '@/lib/bannerSpace';
import { navTheme, usePalette, useTypography } from '@/lib/theme';
import { perfMark, perfReport } from '@/lib/perf';

import migrations from '../../drizzle/migrations';

perfMark('app');

// opened straight on a screen (an icon shortcut, a link), the main screen stays under it: Back leads there
export const unstable_settings = { anchor: '(tabs)' };

/**
 * Any error while drawing — in this layout or any screen — lands here instead of a white screen
 * or a crash: Expo Router wraps the root layout itself in this boundary, so it renders outside the
 * providers below and uses none of them.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <CrashScreen error={error} retry={retry} />;
}

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);
  const devFailMigration = useSettings().devFailMigration;
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  useLanguageSync();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  useEffect(() => {
    if (!success) return;
    // receipts saved before their discounts, markups and rounding were read: made whole once
    settleSavedReceipts();
    // answers the parser could not read: an update may have taught it
    reparseUnreadReceipts();
    // a group's draft tags left on its operations when the app was killed before saving
    restoreGroupTagsDraft();
    // receipts of an OFD this version has just learned: asked right away, however old
    for (const id of requeueNowSupported()) checkReceipt(id).catch(() => {});
    // receipts the phone did not trust the OFD's certificate for: asked again, however old, until they come
    for (const id of certificateFailedReceipts()) checkReceipt(id).catch(() => {});
    recleanReceiptItemNames();
    reguessReceiptItems();
  }, [success]);

  // receipts OFD did not have yet, and products the national catalog was not asked about: checked when
  // the app opens, comes to the front and every couple of minutes while it is open
  useEffect(() => {
    if (!success) return;
    const check = () => {
      checkPending()
        .catch(() => {})
        .then(() => lookupProducts());
    };
    check();
    let timer = setInterval(check, 2 * 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      clearInterval(timer);
      if (state === 'active') {
        check();
        timer = setInterval(check, 2 * 60_000);
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [success]);

  useEffect(() => {
    if (success) perfReport('migrations done', 'app');
  }, [success]);

  useEffect(ensureDefaultTags, []);

  // daily backup into the picked folder: when the app opens or comes to the front, a few seconds
  // after the main screen is up, so it never slows the start (no background task of the OS)
  useEffect(() => {
    if (!success) return;
    let timer = setTimeout(autoBackupIfDue, 4000);
    const sub = AppState.addEventListener('change', (state) => {
      clearTimeout(timer);
      if (state === 'active') timer = setTimeout(autoBackupIfDue, 2000);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [success]);

  // notifications collected while the app was closed move into the database when it comes to the front
  useEffect(() => {
    if (!success || !collectorAvailable) return;
    const collect = () => {
      importCollectedNotifications();
      // deposit interest needs no question: written as it comes (DECISIONS «Проценты по депозиту — сами»)
      autoRecordPushes();
    };
    collect();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') collect();
    });
    return () => sub.remove();
  }, [success]);

  // QRych Dev can fake a failed migration from settings to see the screen
  const migrationError = error ?? (__DEV__ && devFailMigration ? new Error('pretend (dev): no such column: items.example') : null);
  if (migrationError) return <MigrationFailedScreen error={migrationError} />;
  if (!success) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    // edge-to-edge on Android: the keyboard's height comes from here, the window does not shrink for it
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
    <ThemeProvider value={navTheme(c)}>
      <CategoriesProvider>
      <StatusBar style={c.scheme === 'dark' ? 'light' : 'dark'} />
      {/* the window the bottom banners are placed in: a tab measures its bottom edge against it */}
      <View style={{ flex: 1 }} onLayout={(e) => setRootHeight(e.nativeEvent.layout.height)}>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: c.bg },
          headerShadowVisible: false,
          // iOS would show the previous screen's name here, and the tabs' route name is "(tabs)"
          headerBackButtonDisplayMode: 'minimal',
          headerTitleStyle: { fontFamily: type.family, fontWeight: '600' },
          // picked on the phone 2026-11-08: the new screen comes from the right, the old one moves a little left
          animation: 'ios_from_right',
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="add" options={{ presentation: 'modal', headerShown: false, animation: 'fade_from_bottom' }} />
        {/* its own header is the search field; it fades in over the list, as a search opened on the spot */}
        <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="transaction/[id]" options={{ title: '' }} />
        <Stack.Screen name="receipt-page/[id]" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="receipt-split/[id]" options={{ presentation: 'modal', headerShown: false, animation: 'fade_from_bottom' }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="category/[id]" options={{ title: '' }} />
        <Stack.Screen name="categories/index" options={{ title: t('categories.title') }} />
        <Stack.Screen name="categories/[id]" options={{ title: '' }} />
        <Stack.Screen name="accounts/index" options={{ title: t('accounts.title') }} />
        <Stack.Screen name="account/[id]" options={{ title: '' }} />
        <Stack.Screen name="transfer" options={{ title: '' }} />
        <Stack.Screen name="accounts/[id]" options={{ title: '' }} />
        <Stack.Screen name="backup" options={{ title: t('settings.backup') }} />
        <Stack.Screen name="tags" options={{ title: t('tags.title') }} />
        <Stack.Screen name="places" options={{ title: t('places.title') }} />
        <Stack.Screen name="tag" options={{ title: '' }} />
        <Stack.Screen name="place" options={{ title: '' }} />
        <Stack.Screen name="product" options={{ title: '' }} />
        <Stack.Screen name="stats-blocks" options={{ title: t('statsBlocks.title') }} />
        <Stack.Screen name="inbox" options={{ title: t('inbox.title') }} />
        <Stack.Screen name="bank-notifications" options={{ title: t('bank.title') }} />
        <Stack.Screen name="scan-log" options={{ title: t('scanLog.title') }} />
      </Stack>
      <ResolvedBanner />
      <UndoBanner />
      </View>
      <AppLock />
      </CategoriesProvider>
    </ThemeProvider>
    </KeyboardProvider>
  );
}
