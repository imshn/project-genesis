import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// SINGLE_BUNDLE=1 folds the lazy-loaded chunks into one file (used for the hosted preview,
// which takes a limited number of files per upload).
const single = !!process.env.SINGLE_BUNDLE;

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  assetsInclude: ['**/*.glb'],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 12000,
    rollupOptions: single ? { output: { inlineDynamicImports: true } } : undefined,
  },
  server: { port: 5173 },
});
