// Dev loop for QRych Dev: forwards Metro's port to the phone over USB and starts Metro.
// Code changes then reach the phone instantly (Fast Refresh); no APK rebuild needed.
import { spawn, spawnSync } from 'node:child_process';

import { adb, root, variants } from './android.mjs';

const PORT = '8081';
const forward = () => spawnSync(adb(), ['reverse', `tcp:${PORT}`, `tcp:${PORT}`], { encoding: 'utf8' });

const first = forward();
if (first.status !== 0) {
  console.warn('adb reverse failed (phone not connected over USB?). Over Wi-Fi the app will ask for the dev server address.');
  console.warn(first.stderr?.trim());
}
// the forwarding is lost whenever the phone reconnects over USB; quietly restore it
setInterval(forward, 5000).unref();

const metro = spawn('npx', ['expo', 'start', '--dev-client', '--port', PORT, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, ...variants.dev.env },
  shell: process.platform === 'win32',
});
metro.on('exit', (code) => process.exit(code ?? 0));
