// Windows only: point Gradle at the newest CMake from the Android SDK.
// The default CMake 3.22.1 bundles ninja 1.10, which fails on paths over 260 chars
// (React Native codegen paths easily exceed that). ninja >= 1.12 (CMake 3.31+) handles them
// when Windows long paths are enabled. Install it via Android Studio > SDK Manager > SDK Tools > CMake.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
};

function findSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

const withWindowsCmake = (config) =>
  withDangerousMod(config, [
    'android',
    async (cfg) => {
      if (process.platform !== 'win32') return cfg;
      const sdk = findSdk();
      const cmakeRoot = sdk && path.join(sdk, 'cmake');
      if (!cmakeRoot || !fs.existsSync(cmakeRoot)) return cfg;

      const newest = fs
        .readdirSync(cmakeRoot)
        .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
        .sort(compareVersions)
        .pop();
      if (!newest || compareVersions(newest, '3.31.0') < 0) {
        console.warn('[withWindowsCmake] CMake 3.31+ not found in the Android SDK, native build may hit the 260-char path limit');
        return cfg;
      }

      const file = path.join(cfg.modRequest.platformProjectRoot, 'local.properties');
      const esc = (p) => p.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
      const lines = (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
        .split(/\r?\n/)
        .filter((l) => l && !l.startsWith('cmake.dir=') && !l.startsWith('sdk.dir='));
      lines.push(`sdk.dir=${esc(sdk)}`, `cmake.dir=${esc(path.join(cmakeRoot, newest))}`);
      fs.writeFileSync(file, lines.join('\n') + '\n');
      return cfg;
    },
  ]);

module.exports = withWindowsCmake;
