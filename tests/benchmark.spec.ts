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
            const clear = gl.clear
            let renders = 0
            gl.clear = function (mask) {
              renders++
              clear.call(this, mask)
            }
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
              measure: () => ({ peak, resident: memory(), renders }),
              resetPeak: () => {
                peak = 0
              },
            })
          })
          await mock(page, undefined, true)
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
          const frames = (n: number) =>
            page.evaluate(async (n) => {
              const start = performance.now()
              for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
              return performance.now() - start
            }, n)
          const server = page.locator('#options').getByText('Shared cinema', { exact: true })
          await server.waitFor()
          await page.evaluate(() => (window as any).resetPeak())
          const start = performance.now()
          await server.evaluate((e) => e.click())
          await expect(page.locator('#account')).toBeHidden()
          await frames(2)
          const firstMs = Math.round(performance.now() - start)
          await expect(page.locator('#catalogStatus')).toHaveText(size + ' titles', { timeout: 90000 })
          const completeMs = Math.round(performance.now() - start)
          await page.keyboard.down('d')
          const pacing = await page.evaluate(async (cross) => {
            const times: number[] = []
            const measure = () => (window as any).measure().renders as number
            let last = measure()
            let maxRenders = 0
            const label = document.querySelector('#aisles span')
            do {
              const t = await new Promise<number>(requestAnimationFrame)
              const count = measure()
              maxRenders = Math.max(maxRenders, count - last)
              if (count > last) times.push(t)
              last = count
            } while (times.length < 25 || (cross && !label?.textContent?.includes('Aisle 2 /')))
            const gaps = times
              .slice(1)
              .map((t, i) => t - times[i]!)
              .sort((a, b) => a - b)
            return {
              walkingFps: +((1000 * gaps.length) / (times.at(-1)! - times[0]!)).toFixed(1),
              p95Ms: +gaps[Math.floor(gaps.length * 0.95)]!.toFixed(1),
              worstMs: +gaps.at(-1)!.toFixed(1),
              maxRenders,
            }
          }, size > 10)
          await page.keyboard.up('d')
          expect(pacing.maxRenders).toBe(1)
          if (size > 10) {
            for (let j = 0; j < 6; j++) {
              await page.locator('#aisleNext').evaluate((e) => e.click())
              await frames(2)
            }
          }
          // Wait for the progressive upload queue to drain before reporting
          // resident memory. Two frames alone can sample a half-painted room.
          const { peak, resident } = await page.evaluate(async () => {
            let idle = 0
            let previous = (window as any).measure()
            while (idle < 2) {
              await new Promise(requestAnimationFrame)
              const sample = (window as any).measure()
              idle = sample.renders === previous.renders ? idle + 1 : 0
              previous = sample
            }
            return previous
          })
          expect(resident).toBeGreaterThan(1)
          expect(peak).toBeLessThan(65)
          const session = await page.context().newCDPSession(page)
          await session.send('HeapProfiler.collectGarbage')
          const heap = (await session.send('Runtime.getHeapUsage')).usedSize / 1048576
          console.log(
            JSON.stringify({
              mobile,
              size,
              firstMs,
              completeMs,
              ...pacing,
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
