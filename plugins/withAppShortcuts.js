// Long press on the app icon (Android): «Сканировать чек» and «Добавить расход». Static shortcuts — no
// package and no native code: each opens a link of the app's own scheme (qrych://scan, qrych://add), and
// Expo Router takes it to that screen, with the main screen under it (unstable_settings.anchor in the root layout).
// The labels are Russian only: the launcher shows them in the phone's language, which is not the app's.
// iOS has none for now (its quick actions need native code; ROADMAP wave 12).
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const SHORTCUTS = [
  {
    id: 'scan',
    label: 'Сканировать чек',
    long: 'Сканировать чек',
    // Material «qr_code_scanner»
    icon: 'M9.5,6.5v3h-3v-3H9.5M11,5H5v6h6V5L11,5zM9.5,14.5v3h-3v-3H9.5M11,13H5v6h6V13L11,13zM17.5,6.5v3h-3v-3H17.5M19,5h-6v6h6V5L19,5zM13,13h1.5v1.5H13V13zM14.5,14.5H16V16h-1.5V14.5zM16,13h1.5v1.5H16V13zM13,16h1.5v1.5H13V16zM14.5,17.5H16V19h-1.5V17.5zM16,16h1.5v1.5H16V16zM17.5,14.5H19V16h-1.5V14.5zM17.5,17.5H19V19h-1.5V17.5zM22,7h-2V4h-3V2h5V7zM22,22v-5h-2v3h-3v2H22zM2,22h5v-2H4v-3H2V22zM2,2v5h2V4h3V2H2z',
  },
  {
    id: 'add',
    label: 'Добавить расход',
    long: 'Добавить расход',
    // Material «add»
    icon: 'M19,13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  },
];

// «Чернила»: ink on paper, as the app icon of QRych Dev; the launcher masks it into its own shape
const PAPER = '#F9F6F3';
const INK = '#1A1816';

// adaptive icon: 108 dp, the 24-unit glyph scaled ×2 to 48 dp in the middle
const foreground = (d) => `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:translateX="30" android:translateY="30" android:scaleX="2" android:scaleY="2">
    <path android:fillColor="${INK}" android:pathData="${d}"/>
  </group>
</vector>
`;
const adaptive = (id) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/qrych_shortcut_bg"/>
  <foreground android:drawable="@drawable/qrych_shortcut_${id}_fg"/>
</adaptive-icon>
`;

const shortcutsXml = (pkg, scheme) => `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${SHORTCUTS.map(
  (s) => `  <shortcut android:shortcutId="${s.id}" android:enabled="true" android:icon="@drawable/qrych_shortcut_${s.id}"
      android:shortcutShortLabel="@string/qrych_shortcut_${s.id}" android:shortcutLongLabel="@string/qrych_shortcut_${s.id}_long">
    <intent android:action="android.intent.action.VIEW" android:data="${scheme}://${s.id}"
        android:targetPackage="${pkg}" android:targetClass="${pkg}.MainActivity"/>
  </shortcut>`,
).join('\n')}
</shortcuts>
`;

const withAppShortcuts = (config) => {
  const pkg = config.android?.package;
  const scheme = Array.isArray(config.scheme) ? config.scheme[0] : config.scheme;
  if (!pkg || !scheme) throw new Error('withAppShortcuts: android.package and scheme are needed');

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
      for (const dir of ['xml', 'drawable', 'drawable-anydpi-v26', 'values']) fs.mkdirSync(path.join(res, dir), { recursive: true });
      fs.writeFileSync(path.join(res, 'xml/qrych_shortcuts.xml'), shortcutsXml(pkg, scheme));
      for (const s of SHORTCUTS) {
        fs.writeFileSync(path.join(res, `drawable/qrych_shortcut_${s.id}_fg.xml`), foreground(s.icon));
        fs.writeFileSync(path.join(res, `drawable-anydpi-v26/qrych_shortcut_${s.id}.xml`), adaptive(s.id));
        // below Android 8 (no adaptive icons; not a phone QRych runs on, but the resource must exist): the glyph alone
        fs.writeFileSync(path.join(res, `drawable/qrych_shortcut_${s.id}.xml`), foreground(s.icon));
      }
      const strings = SHORTCUTS.flatMap((s) => [
        `  <string name="qrych_shortcut_${s.id}">${s.label}</string>`,
        `  <string name="qrych_shortcut_${s.id}_long">${s.long}</string>`,
      ]).join('\n');
      fs.writeFileSync(
        path.join(res, 'values/qrych_shortcuts.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="qrych_shortcut_bg">${PAPER}</color>\n${strings}\n</resources>\n`,
      );
      return cfg;
    },
  ]);

  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity['meta-data'] = (activity['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    activity['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/qrych_shortcuts' } });
    return cfg;
  });
};

module.exports = withAppShortcuts;
