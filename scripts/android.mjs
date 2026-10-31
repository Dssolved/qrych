// Shared helpers for the build/dev scripts: Android SDK lookup, adb, running commands.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const androidDir = path.join(root, 'android');
const win = process.platform === 'win32';

export const variants = {
  release: {
    env: {},
    task: 'assembleRelease',
    apk: 'android/app/build/outputs/apk/release/app-release.apk',
    pkg: 'kz.qrych.app',
  },
  dev: {
    env: { APP_VARIANT: 'development' },
    task: 'assembleDebug',
    apk: 'android/app/build/outputs/apk/debug/app-debug.apk',
    pkg: 'kz.qrych.app.dev',
  },
};

export function sdkDir() {
  return [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
  ].find((p) => p && existsSync(p));
}

export function adb() {
  const sdk = sdkDir();
  const local = sdk && path.join(sdk, 'platform-tools', win ? 'adb.exe' : 'adb');
  return local && existsSync(local) ? local : 'adb';
}

/** Runs a command, streams its output; exits the script on failure unless exitOnError is false. */
export function run(cmd, args, { cwd = root, env = {}, exitOnError = true } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
    // .cmd/.bat (npx, gradlew.bat) need a shell on Windows
    shell: win && !cmd.endsWith('.exe'),
  });
  if (res.status !== 0 && exitOnError) process.exit(res.status ?? 1);
  return res.status === 0;
}

/** Absolute path: cmd may be configured not to search the current directory. */
export const gradlew = path.join(androidDir, win ? 'gradlew.bat' : 'gradlew');
