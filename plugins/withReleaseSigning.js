// The real QRych is signed with Artyom's own key, not the Expo template's debug key that every Expo project shares
// (AUDIT B7, DECISIONS 2026-12-07 «Безопасность»). The key and its passwords never enter the repository: Gradle reads
// them from ~/.gradle/gradle.properties on the computer that builds the real QRych:
//   QRYCH_UPLOAD_STORE_FILE=C:/Users/<you>/.qrych/qrych.keystore
//   QRYCH_UPLOAD_STORE_PASSWORD=…
//   QRYCH_UPLOAD_KEY_ALIAS=qrych
//   QRYCH_UPLOAD_KEY_PASSWORD=…
// Without them the release stays on the debug key (CI, Andrey) — scripts/build-apk.mjs refuses to build the real
// QRych that way. QRych Dev is a debug build and keeps the debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// qrych: release signing';

const RELEASE_CONFIG = `
        ${MARK}
        if (findProperty('QRYCH_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(findProperty('QRYCH_UPLOAD_STORE_FILE'))
                storePassword findProperty('QRYCH_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('QRYCH_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('QRYCH_UPLOAD_KEY_PASSWORD')
            }
        }`;

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes(MARK)) return cfg;
    const configs = /signingConfigs\s*\{/;
    // the release build type's line, after the template's "Caution!" comment
    const releaseLine = /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/;
    if (!configs.test(gradle) || !releaseLine.test(gradle)) {
      throw new Error('withReleaseSigning: the template build.gradle changed — signingConfigs or the release signingConfig not found');
    }
    gradle = gradle.replace(configs, (m) => m + RELEASE_CONFIG);
    gradle = gradle.replace(releaseLine, '$1signingConfig signingConfigs.findByName(\'release\') ?: signingConfigs.debug');
    cfg.modResults.contents = gradle;
    return cfg;
  });

module.exports = withReleaseSigning;
