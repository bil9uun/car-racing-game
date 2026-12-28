import { defineConfig } from 'vite';
import { lanProxy } from '../vite.config.js';
// Dev config for tool pages: no reloads while other people edit files.
export default defineConfig({ server: { hmr: false, fs: { strict: false }, proxy: lanProxy } });
