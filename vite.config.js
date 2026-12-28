import { defineConfig } from 'vite';
// `vite dev` beside `node server/index.js`. The Host header is kept because the server compares it with the page's origin.
export const lanProxy = { '/ws': { target: 'ws://localhost:8080', ws: true, changeOrigin: false } };
export default defineConfig({ base: './', server: { proxy: lanProxy }, build: { target: 'es2022', chunkSizeWarningLimit: 2000 } });
