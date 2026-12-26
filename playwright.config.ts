import { defineConfig } from '@playwright/test'

const browser = process.env.AISLE_BROWSER ?? (process.env.AISLE_WEBKIT === '1' ? 'webkit' : 'chromium')
const webkit = browser === 'webkit'
const firefox = browser === 'firefox'

export default defineConfig({
  testDir: 'tests',
  grep:
    process.env.AISLE_WEBKIT === '1'
      ? /mobile handoff/
      : firefox
        ? /browse by genre|without WebGL|built CSP|reliability|normalizeGuid/
        : undefined,
  workers: 1,
  timeout: 60000,
  use: {
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
    browserName: webkit ? 'webkit' : firefox ? 'firefox' : 'chromium',
    launchOptions:
      webkit || firefox
        ? {}
        : {
            executablePath: process.env.CHROMIUM_PATH,
            args: ['--enable-unsafe-swiftshader'],
          },
  },
})
