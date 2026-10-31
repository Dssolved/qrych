import type { ConfigContext, ExpoConfig } from 'expo/config';

// Two apps side by side on the phone:
//   QRych      — kz.qrych.app,     the real one with real data (release APK)
//   QRych Dev  — kz.qrych.app.dev, dev client that loads JS from Metro; its own DB for test data
// Base settings live in app.json; this file only swaps what differs per variant.
const IS_DEV = process.env.APP_VARIANT === 'development';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_DEV ? 'QRych Dev' : 'QRych',
  slug: config.slug ?? 'qrych',
  scheme: IS_DEV ? 'qrych-dev' : 'qrych',
  ios: { ...config.ios, bundleIdentifier: IS_DEV ? 'kz.qrych.app.dev' : 'kz.qrych.app' },
  android: { ...config.android, package: IS_DEV ? 'kz.qrych.app.dev' : 'kz.qrych.app' },
});
