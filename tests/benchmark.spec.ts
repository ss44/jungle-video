import { test, expect } from '@playwright/test'
import { mock } from './plex-mock'

// Measure only synthetic content. Instrument the test browser, never the hosted app.
if (process.env.AISLE_BENCHMARK === '1') {
  for (const mobile of [false, true]) {
    test.describe(mobile ? 'mobile' : 'desktop', () => {
      test.use(
        mobile
          ? {
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
              deviceScaleFactor: 2,
            }
          : {},
      )
      for (const size of [10, 1000, 50000]) {
        test(`benchmark ${size} titles`, async ({ page }) => {
          test.setTimeout(180000)
          await page.addInitScript(() => {
            const gl = WebGL2RenderingContext.prototype
            const allocate = gl.texStorage2D,
              release = gl.deleteTexture
            const sizes = new Map<WebGLTexture, number>()
            let peak = 0
            function memory() {
              return [...sizes.values()].reduce((n, x) => n + x, 0) / 1048576
            }
            gl.texStorage2D = function (target, levels, format, width, height) {
              allocate.call(this, target, levels, format, width, height)
              if (target !== this.TEXTURE_2D) return
              const texture = this.getParameter(this.TEXTURE_BINDING_2D)
              let bytes = 0
              for (let i = 0; i < levels; i++)
                bytes += 4 * Math.max(1, width >> i) * Math.max(1, height >> i)
              sizes.set(texture, bytes)
              peak = Math.max(peak, memory())
            }
            gl.deleteTexture = function (texture) {
              if (texture) sizes.delete(texture)
              release.call(this, texture)
            }
            Object.assign(window, {
              measure: () => ({ peak, resident: memory() }),
              resetPeak: () => {
                peak = 0
              },
            })
          })
          await mock(page)
          await page.route('**/library/sections/1/all?*', (route) => {
            const params = new URL(route.request().url()).searchParams
            const offset = Number(params.get('X-Plex-Container-Start'))
            const length = Math.min(size - offset, Number(params.get('X-Plex-Container-Size')))
            const Metadata = Array.from({ length }, (_, i) => ({
              title: 'Title ' + (offset + i + 1),
              ratingKey: String(offset + i + 1),
              Genre: [{ tag: 'Drama' }],
            }))
            return route.fulfill({ json: { MediaContainer: { totalSize: size, offset, Metadata } } })
          })
          await page.locator('#authorize').click()
          await page.locator('#options').getByText('Shared cinema', { exact: true }).click()
          const frames = (n: number) =>
            page.evaluate(async (n) => {
              const start = performance.now()
              for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
              return performance.now() - start
            }, n)
          await page.getByText('Film shelf', { exact: true }).waitFor()
          await page.evaluate(() => (window as any).resetPeak())
          const start = performance.now()
          await page.getByText('Film shelf', { exact: true }).evaluate((e) => e.click())
          await expect(page.locator('#account')).toBeHidden()
          await frames(2)
          const firstMs = Math.round(performance.now() - start)
          await expect(page.locator('#catalogStatus')).toHaveText(size + ' titles', { timeout: 90000 })
          const completeMs = Math.round(performance.now() - start)
          await page.keyboard.down('d')
          const walkingFps = 24000 / (await frames(24))
          await page.keyboard.up('d')
          if (size > 10) {
            // Exercise the near/far boundary as well as moving the whole window.
            await page.keyboard.down('d')
            await expect(page.locator('#aisles span')).toContainText('Aisle 2 /', { timeout: 60000 })
            await page.keyboard.up('d')
            for (let j = 0; j < 6; j++) {
              await page.locator('#aisleNext').evaluate((e) => e.click())
              await frames(2)
            }
          }
          const { peak, resident } = await page.evaluate(() => (window as any).measure())
          expect(resident).toBeGreaterThan(1)
          expect(peak).toBeLessThan(125)
          const session = await page.context().newCDPSession(page)
          await session.send('HeapProfiler.collectGarbage')
          const heap = (await session.send('Runtime.getHeapUsage')).usedSize / 1048576
          console.log(
            JSON.stringify({
              mobile,
              size,
              firstMs,
              completeMs,
              walkingFps: +walkingFps.toFixed(1),
              peak: +peak.toFixed(1),
              resident: +resident.toFixed(1),
              heap: +heap.toFixed(1),
            }),
          )
          await page.locator('#search').click()
          await page.getByRole('searchbox').fill('Title ' + size)
          await page.locator('#results button').click()
          await page.locator('#locate').click()
          await page.keyboard.press('Enter')
          await expect(page.locator('#inspect')).toBeVisible()
          await expect(page.locator('#inspect h1')).toHaveText('Title ' + size)
        })
      }
    })
  }
}
