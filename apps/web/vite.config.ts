import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    /*
     * The API and the app share an origin in the browser, so the session cookie
     * is first-party. Without this it would have to be `SameSite=None`, which
     * requires `Secure`, which `http://localhost` is not — the flow would work
     * everywhere except on the machine it is developed on.
     */
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET ?? 'http://127.0.0.1:1234',
        changeOrigin: false,
      },
    },
  },
});
