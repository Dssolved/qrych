import type { ConfigContext, ExpoConfig } from 'expo/config';

// Two apps side by side on the phone:
//   QRych      — kz.qrych.app,     the real one with real data (release APK)
//   QRych Dev  — kz.qrych.app.dev, dev client that loads JS from Metro; its own DB for test data
// Base settings live in app.json; this file only swaps what differs per variant.
const IS_DEV = process.env.APP_VARIANT === 'development';

// The build number comes from the version in app.json (the one place it lives): 0.2.0 → 200, 1.4.12 → 10412.
// It only grows with the version, so Android refuses to put an older QRych over a newer one —
// older code over a database that newer migrations already changed (DECISIONS «Версии»).
function buildNumber(version: string | undefined): number {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '');
  if (!m || Number(m[2]) > 99 || Number(m[3]) > 99) {
    throw new Error(`app.json version must be MAJOR.MINOR.PATCH, MINOR and PATCH up to 99: got ${version}`);
  }
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const build = buildNumber(config.version);
  return {
    ...config,
    name: IS_DEV ? 'QRych Dev' : 'QRych',
    slug: config.slug ?? 'qrych',
    scheme: IS_DEV ? 'qrych-dev' : 'qrych',
    // Dev gets the inverted icon (ink receipt on paper) so the two apps are never confused
    icon: IS_DEV ? './assets/dev/icon.png' : config.icon,
    ios: {
      ...config.ios,
      bundleIdentifier: IS_DEV ? 'kz.qrych.app.dev' : 'kz.qrych.app',
      buildNumber: String(build),
      // on iPhone Dev is red: the two icons sit side by side on one screen
      ...(IS_DEV && { icon: './assets/dev/icon-ios.png' }),
    },
    android: {
      ...config.android,
      package: IS_DEV ? 'kz.qrych.app.dev' : 'kz.qrych.app',
      versionCode: build,
      // drawing over other apps comes from the Expo template; only the dev menu might want it
      blockedPermissions: [...(config.android?.blockedPermissions ?? []), ...(IS_DEV ? [] : ['android.permission.SYSTEM_ALERT_WINDOW'])],
      adaptiveIcon: IS_DEV
        ? {
            ...config.android?.adaptiveIcon,
            backgroundColor: '#F9F6F3',
            foregroundImage: './assets/dev/android-icon-foreground.png',
            backgroundImage: './assets/dev/android-icon-background.png',
          }
        : config.android?.adaptiveIcon,
    },
  };
};
