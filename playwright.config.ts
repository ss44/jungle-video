import { defineConfig } from '@playwright/test'

const webkit = process.env.AISLE_WEBKIT === '1'

export default defineConfig({
  testDir: 'tests',
  grep: webkit ? /mobile handoff/ : undefined,
  workers: 1,
  timeout: 60000,
  use: {
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
    browserName: webkit ? 'webkit' : 'chromium',
    launchOptions: webkit
      ? {}
      : {
          executablePath: process.env.CHROMIUM_PATH,
          args: ['--enable-unsafe-swiftshader'],
        },
  },
})
