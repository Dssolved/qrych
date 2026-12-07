// Builds an APK for the phone: prebuild the native project, then Gradle.
// Usage: node scripts/build-apk.mjs [--dev] [--install] [--all-abis]
//   --dev      QRych Dev (debug build with the dev client, loads JS from Metro)
//   --install  install on the connected phone afterwards
//   --all-abis build for every CPU type, not just arm64 (slower; not needed for modern phones)
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { adb, androidDir, gradlew, root, run, sdkDir, variants } from './android.mjs';

const name = process.argv.includes('--dev') ? 'dev' : 'release';
const variant = variants[name];
const abis = process.argv.includes('--all-abis') ? [] : ['-PreactNativeArchitectures=arm64-v8a'];

// The real QRych is built only from committed code: its version must say exactly what is inside
// (DEVELOPMENT → «Сборка настоящего QRych»). android/ is generated and git-ignored, so it doesn't count.
if (name === 'release') {
  const dirty = execSync('git status --porcelain', { cwd: root }).toString().trim();
  if (dirty) {
    console.error(`\nUncommitted changes — commit them first, the real QRych is built only from committed code:\n${dirty}\n`);
    process.exit(1);
  }
}

// The real QRych is signed with Artyom's own key (plugins/withReleaseSigning.js): without it Gradle would quietly
// fall back to the shared debug key, and that APK would not install over QRych signed with the own one.
if (name === 'release') {
  const props = path.join(process.env.GRADLE_USER_HOME ?? path.join(os.homedir(), '.gradle'), 'gradle.properties');
  const store = existsSync(props) ? /^QRYCH_UPLOAD_STORE_FILE=(.+)$/m.exec(readFileSync(props, 'utf8'))?.[1].trim() : undefined;
  if (!store || !existsSync(store)) {
    const why = store ? `points to a missing file: ${store}` : 'is not set';
    console.error(`\nNo signing key for the real QRych: QRYCH_UPLOAD_STORE_FILE in ${props} ${why}.\nSee DEVELOPMENT → «Ключ подписи».\n`);
    process.exit(1);
  }
}

// android/ is generated for one package id at a time; switching variants needs a clean prebuild
const marker = path.join(androidDir, '.qrych-variant');
const previous = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null;
const clean = previous !== name ? ['--clean'] : [];

run('npx', ['expo', 'prebuild', '-p', 'android', '--no-install', ...clean], { env: variant.env });
writeFileSync(marker, name);
// On Windows Gradle sometimes fails to start NDK's llvm-strip (file briefly locked); a retry passes
const gradle = () => run(gradlew, [variant.task, ...abis], { cwd: androidDir, env: variant.env, exitOnError: false });
if (!gradle()) {
  console.warn('\nGradle failed, retrying once (transient llvm-strip / file lock failures are common on Windows)\n');
  if (!gradle()) process.exit(1);
}
console.log(`\nAPK: ${variant.apk}`);

// whose key signed it: the shared debug key's owner is "CN=Android Debug"
if (name === 'release') {
  const tools = path.join(sdkDir() ?? '', 'build-tools');
  const latest = existsSync(tools) ? readdirSync(tools).sort().at(-1) : undefined;
  const apksigner = latest && path.join(tools, latest, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
  if (apksigner && existsSync(apksigner)) run(apksigner, ['verify', '--print-certs', path.join(root, variant.apk)]);
}

if (process.argv.includes('--install')) run(adb(), ['install', '-r', path.join(root, variant.apk)]);
