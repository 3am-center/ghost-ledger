import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@ghost-ledger/core': path.resolve(__dirname, '../../packages/core/src'),
      '@ghost-ledger/messaging': path.resolve(__dirname, '../../packages/messaging/src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/ingest': 'http://127.0.0.1:8787',
      '/demo': 'http://127.0.0.1:8787',
      '/admin': 'http://127.0.0.1:8787',
      '/api': 'http://127.0.0.1:8787',
      '/wallets': 'http://127.0.0.1:8787',
      '/stream': 'http://127.0.0.1:8787',
    },
  },
});
