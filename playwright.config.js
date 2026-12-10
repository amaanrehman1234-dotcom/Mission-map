import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  use: {
    browserName: 'chromium',
    baseURL: 'http://localhost:8000',
    viewport: { width: 402, height: 874 },
    hasTouch: true,
    isMobile: true,
    permissions: ['geolocation'],
    trace: 'off',
  },
  webServer: { command: 'python3 -m http.server 8000', url: 'http://localhost:8000', reuseExistingServer: true },
});
