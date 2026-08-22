import { defineConfig, devices } from '@playwright/test';

/**
 * The parity check runs at exactly the deck's logical size, so both renderers
 * scale by 1 and a pixel diff means a real difference rather than a resampling
 * artefact.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  },
  /*
   * Two servers: the app, and the collaboration server the collaboration spec
   * talks to. The collab server gets a throwaway database per run, so a test
   * never inherits a document a previous run left behind — and its port is
   * checked over HTTP because Hocuspocus answers there as well as on the socket.
   */
  webServer: [
    {
      command: 'pnpm --filter @openslides/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @openslides/collab start',
      url: 'http://127.0.0.1:1234',
      reuseExistingServer: true,
      timeout: 60_000,
      env: { COLLAB_DB: ':memory:' },
    },
  ],
});
