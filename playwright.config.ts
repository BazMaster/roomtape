import { defineConfig, devices } from '@playwright/test';

/** The tests run against the real build, because the service worker exists only there. */
export default defineConfig({
    testDir: 'e2e',
    testIgnore: 'media.spec.ts',
    workers: 2,
    // The longest scenario takes up to 20 seconds in WebKit, but a busy computer can be several times slower.
    timeout: 60_000,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: 'http://localhost:8171',
        locale: 'en-GB',
        trace: 'retain-on-failure',
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    ],
    webServer: {
        command: 'npm run build && npm run preview',
        url: 'http://localhost:8171',
        reuseExistingServer: false,
        timeout: 180_000,
    },
});
