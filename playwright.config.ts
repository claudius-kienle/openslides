import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

/** Shared with `tests/accounts.spec.ts`, which reads its sign-in links here. */
export const MAIL_SPOOL = resolve('.data/test-mail');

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
      env: {
        COLLAB_DB: ':memory:',
        // Accounts exist only when the server can sign a session, so the
        // accounts spec needs this. Every other spec uses ad-hoc rooms, which
        // are governed separately and unaffected by it.
        AUTH_SECRET: 'test-secret-for-playwright-only-not-a-real-one',
        // A magic link has to open in the *application*, which proxies /api.
        BETTER_AUTH_URL: 'http://localhost:5173',
        // The mail nobody sends: links are written here, and the accounts spec
        // reads them. This is the test's inbox.
        AUTH_DEV_MAILER: '1',
        MAIL_SPOOL,
      },
    },
  ],
});
