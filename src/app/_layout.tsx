import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useFonts } from 'expo-font';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { db } from '@/db/client';
import { retryPendingReceipts } from '@/db/repo';
import { useLanguageSync } from '@/i18n';
import { navTheme, usePalette, useTypography } from '@/lib/theme';
import { FONT_FAMILIES } from '@/lib/typography';

import migrations from '../../drizzle/migrations';

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);
  // fonts are bundled assets: loading is near-instant, a failure just falls back to the system font
  const [fontsLoaded, fontError] = useFonts(FONT_FAMILIES);
  const c = usePalette();
  const type = useTypography();
  const { t } = useTranslation();
  useLanguageSync();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  useEffect(() => {
    if (success) retryPendingReceipts().catch(() => {});
  }, [success]);

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: c.danger, fontSize: 16 }}>DB migration failed: {error.message}</Text>
      </View>
    );
  }
  if (!success || (!fontsLoaded && !fontError)) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <ThemeProvider value={navTheme(c)}>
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
      </Stack>
    </ThemeProvider>
  );
}
