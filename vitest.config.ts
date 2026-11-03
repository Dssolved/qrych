import path from 'node:path';

import { defineConfig } from 'vitest/config';

// the app's "@/…" import alias (tsconfig paths), so tests can load modules that use it
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
});
