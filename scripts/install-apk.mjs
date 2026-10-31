// Installs the last built APK on the connected phone. Usage: node scripts/install-apk.mjs [--dev]
import path from 'node:path';

import { adb, root, run, variants } from './android.mjs';

const variant = variants[process.argv.includes('--dev') ? 'dev' : 'release'];
run(adb(), ['install', '-r', path.join(root, variant.apk)]);
