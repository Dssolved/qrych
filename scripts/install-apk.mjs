// Installs the release APK on the connected phone; finds adb in the Android SDK if it's not on PATH.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')]
  .find((p) => p && existsSync(p));
const local = sdk && path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const adb = local && existsSync(local) ? local : 'adb';

const apk = path.resolve(import.meta.dirname, '../android/app/build/outputs/apk/release/app-release.apk');
const res = spawnSync(adb, ['install', '-r', apk], { stdio: 'inherit' });
process.exit(res.status ?? 1);
