import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': { target: 'http://backend:4000', changeOrigin: true },
      '/ws': { target: 'ws://backend:4000', ws: true },
      // relative media URLs only exist behind nginx's /media/ alias, not on the Vite dev server
      '/media': { target: 'http://nginx:80', changeOrigin: true },
    },
  },
  preview: {
    port: 3000,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
