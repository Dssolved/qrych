// Release APK for the phone: prebuild native project, then Gradle. Works from cmd, PowerShell and bash.
// Usage: npm run apk [-- --all-abis]
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const run = (cmd, args, cwd) => {
  const res = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) process.exit(res.status ?? 1);
};

const root = path.resolve(import.meta.dirname, '..');
// arm64 covers every modern phone and builds ~4x faster than all ABIs
const abis = process.argv.includes('--all-abis') ? [] : ['-PreactNativeArchitectures=arm64-v8a'];

const android = path.join(root, 'android');
run('npx', ['expo', 'prebuild', '-p', 'android', '--no-install'], root);
// absolute path: cmd may be configured not to look in the current directory
run(path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), ['assembleRelease', ...abis], android);
console.log('\nAPK: android/app/build/outputs/apk/release/app-release.apk');
