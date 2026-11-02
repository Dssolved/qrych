import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useFonts } from 'expo-font';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Text, View } from 'react-native';

import { db } from '@/db/client';
import { importCollectedNotifications, recheckMismatches, retryPendingReceipts } from '@/db/repo';
import { CategoriesProvider } from '@/hooks/useCategories';
import { useLanguageSync } from '@/i18n';
import { collectorAvailable } from '@/lib/kaspiNotifications';
import { navTheme, usePalette, useTypography } from '@/lib/theme';
import { perfMark, perfReport } from '@/lib/perf';
import { DEV_FONT_FAMILIES } from '@/lib/typography';

import migrations from '../../drizzle/migrations';

perfMark('app');

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);
  // Onest is embedded natively; only the dev comparison fonts load here, without blocking anything
  useFonts(__DEV__ ? DEV_FONT_FAMILIES : []);
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  useLanguageSync();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  useEffect(() => {
    if (!success) return;
    recheckMismatches();
    retryPendingReceipts().catch(() => {});
  }, [success]);

  useEffect(() => {
    if (success) perfReport('migrations done', 'app');
  }, [success]);

  // notifications collected while the app was closed move into the database when it comes to the front
  useEffect(() => {
    if (!success || !collectorAvailable) return;
    importCollectedNotifications();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') importCollectedNotifications();
    });
    return () => sub.remove();
  }, [success]);

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: c.danger, fontSize: 16 }}>DB migration failed: {error.message}</Text>
      </View>
    );
  }
  if (!success) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <ThemeProvider value={navTheme(c)}>
      <CategoriesProvider>
      <StatusBar style={c.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: c.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: type.family, fontWeight: '600' },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="add" options={{ presentation: 'modal', title: t('add.new') }} />
        <Stack.Screen name="transaction/[id]" options={{ title: '' }} />
        <Stack.Screen name="category/[id]" options={{ title: '' }} />
        <Stack.Screen name="categories/index" options={{ title: t('categories.title') }} />
        <Stack.Screen name="categories/[id]" options={{ title: '' }} />
        <Stack.Screen name="bank-notifications" options={{ title: t('bank.title') }} />
        <Stack.Screen name="scan-log" options={{ title: t('scanLog.title') }} />
      </Stack>
      </CategoriesProvider>
    </ThemeProvider>
  );
}
