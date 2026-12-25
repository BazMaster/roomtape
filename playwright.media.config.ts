import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.ts';

/** Makes the pictures for the README: npm run screenshots */
export default defineConfig({
    ...base,
    testIgnore: [],
    testMatch: 'media.spec.ts',
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
