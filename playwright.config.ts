import { defineConfig, devices } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

/** Shared with `tests/accounts.spec.ts`, which reads its sign-in links here. */
export const MAIL_SPOOL = resolve('.data/test-mail');

/**
 * Uploaded images, somewhere a run may throw away. The documents live in
 * `:memory:` and disappear with the process; without this the files they refer
 * to would pile up beside the development server's own.
 */
const ASSET_DIR = resolve('.data/test-assets');
rmSync(ASSET_DIR, { recursive: true, force: true });

/**
 * The parity check runs at exactly the deck's logical size, so both renderers
 * scale by 1 and a pixel diff means a real difference rather than a resampling
 * artefact.
 *
 * Both servers run on ports of their own, away from the 5173/1234 a person
 * develops on. `reuseExistingServer` would otherwise hand the suite whatever is
 * already listening — including a development server reading `.env`, with a
 * real mail account configured, which is how a test run ends up posting sign-in
 * links to a stranger's inbox instead of to its own spool file.
 */
const WEB_PORT = 5273;
const COLLAB_PORT = 1235;
const APP_URL = `http://localhost:${WEB_PORT}`;
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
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
      url: APP_URL,
      reuseExistingServer: true,
      timeout: 60_000,
      env: {
        VITE_DEV_PORT: String(WEB_PORT),
        /*
         * The application reaches the collaboration server two ways — the API
         * and the document socket — and both now go through the dev server's
         * proxy to whichever one this run started. The socket's address is
         * deliberately *not* configured here: it is derived from the page's
         * origin, and a test run that told it where to connect would be the one
         * arrangement no real browser uses.
         */
        VITE_API_TARGET: `http://127.0.0.1:${COLLAB_PORT}`,
      },
    },
    {
      command: 'pnpm --filter @openslides/collab start',
      url: `http://127.0.0.1:${COLLAB_PORT}`,
      reuseExistingServer: true,
      timeout: 60_000,
      env: {
        COLLAB_PORT: String(COLLAB_PORT),
        COLLAB_DB: ':memory:',
        // Accounts exist only when the server can sign a session, so the
        // accounts spec needs this. Every other spec uses ad-hoc rooms, which
        // are governed separately and unaffected by it.
        AUTH_SECRET: 'test-secret-for-playwright-only-not-a-real-one',
        // A magic link has to open in the *application*, which proxies /api.
        BETTER_AUTH_URL: APP_URL,
        // …and never through a real mail account, whatever `.env` says.
        SMTP_HOST: '',
        SMTP_USER: '',
        SMTP_PASSWORD: '',
        // The mail nobody sends: links are written here, and the accounts spec
        // reads them. This is the test's inbox.
        AUTH_DEV_MAILER: '1',
        // A suite that signs in a dozen times a minute, all from one address as
        // far as the server can tell, is exactly what the limit is for.
        AUTH_RATE_LIMIT: 'off',
        MAIL_SPOOL,
        DECK_DIR: ASSET_DIR,
      },
    },
  ],
});
