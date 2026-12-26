// Vite config used only by scripts/wiki-shots.mjs: the app's own config, with a
// private dependency cache and no watching or hot reload.
import { mergeConfig } from 'vite';
import base from '../../vite.config.js';

export default mergeConfig(base, {
  cacheDir: process.env.SHOT_CACHE_DIR,
  optimizeDeps: { entries: ['index.html'] },
  server: { open: false, hmr: false, watch: null },
  logLevel: 'error',
});
