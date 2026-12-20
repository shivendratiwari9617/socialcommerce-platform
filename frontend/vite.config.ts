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
    rollupOptions: {
      output: {
        // Libraries change rarely, so splitting them lets browsers keep them cached across releases
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (/node_modules\/(@tanstack|axios|zustand)\//.test(id)) return 'vendor-data';
          if (/node_modules\/(socket\.io-client|engine\.io-client|socket\.io-parser|@socket\.io)\//.test(id)) return 'vendor-realtime';
          if (/node_modules\/(lucide-react|react-hot-toast|date-fns)\//.test(id)) return 'vendor-ui';
          return undefined;
        },
      },
    },
  },
});
