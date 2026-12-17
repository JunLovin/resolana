import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  publicDir: '../data',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    copyPublicDir: false,
    chunkSizeWarningLimit: 1200,
  },
});
