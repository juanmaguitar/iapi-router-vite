import { defineConfig } from 'vite';
import { preact } from '@preact/preset-vite';
import externalize from 'vite-plugin-externalize-dependencies';
import importMaps from './vite-plugin-import-maps.js';

const imports = ['@wordpress/interactivity', '@wordpress/interactivity-router'];

export default defineConfig({
  plugins: [
    preact({ devToolsEnabled: false, prefreshEnabled: false }),
    externalize({ externals: imports }),
    importMaps({ id: 'wp-importmap', imports }),
  ],
  optimizeDeps: { include: imports },
});
