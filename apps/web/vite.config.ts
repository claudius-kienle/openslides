import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The port is configurable so the browser tests can run on one of their own,
    // beside a development server rather than on top of it.
    port: Number(process.env.VITE_DEV_PORT ?? 5173),
    // Bind every interface, so the deck can be opened from a phone on the same
    // network. `strictPort` because a silently different port would break the
    // sign-in links, which are built against a configured URL.
    host: true,
    strictPort: true,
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
      /*
       * The socket travels the same way, and for a second reason: a websocket
       * URL derived from the page's origin is the only one that is also correct
       * on somebody else's laptop. `ws: true` is what makes the dev server
       * forward the upgrade rather than answering it with the application.
       */
      '/collab': {
        target: process.env.VITE_API_TARGET ?? 'http://127.0.0.1:1234',
        changeOrigin: false,
        ws: true,
      },
    },
  },
});
