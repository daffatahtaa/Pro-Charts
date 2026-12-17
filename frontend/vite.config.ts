import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

declare const process: { env: Record<string, string | undefined> };

// The browser only talks to this server, which forwards API calls to the backend. The Host
// header is passed through unchanged, so the backend can check that the Origin matches it.
const backend = process.env.PROCHARTS_API ?? 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    cors: false, // the app is same-origin; other pages get no access through the proxy
    proxy: {
      '/api': { target: backend },
      '/ws': { target: backend, ws: true },
    },
  },
});
