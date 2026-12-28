import { defineConfig, devices } from '@playwright/test'

const PORT = 5187
/** 可选：使用已安装的 Chromium，不下载 Playwright 自带版本 */
const executablePath = process.env.CHROMIUM_PATH

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 15_000,
  use: { baseURL: `http://127.0.0.1:${PORT}`, timezoneId: 'America/New_York', launchOptions: executablePath ? { executablePath } : {} },
  webServer: { command: `npx vite packages/demo --host 127.0.0.1 --port ${PORT} --strictPort`, url: `http://127.0.0.1:${PORT}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})
