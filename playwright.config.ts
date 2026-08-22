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
  webServer: {
    command: 'pnpm --filter @openslides/web dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
