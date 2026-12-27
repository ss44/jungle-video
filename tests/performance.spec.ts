import { expect, test } from '@playwright/test'
import * as T from 'three'
import { AisleDetail } from '../src/aisle-detail'
import { bakeStaticGeometry } from '../src/batches'
import type { Collection } from '../src/collection'
import { Floor } from '../src/floor'
import type { PlexMovie } from '../src/plex'
import { createPopularityIndex } from '../src/popularity'
import { WalkingResolution } from '../src/resolution'
import { shoppers } from '../src/shoppers'
import { mock } from './plex-mock'

test('resolution ignores spikes, restores quality at fixed refresh and responds to sustained load', () => {
  const quality = new WalkingResolution()
  const run = (fps: number, n = 16) => {
    for (let i = 0; i < n; i++) quality.sample(1 / fps)
  }
  run(60, 15)
  run(2, 1)
  expect(quality.scale).toBe(1)
  run(30)
  expect(quality.scale).toBeLessThan(1)
  run(30)
  expect(quality.scale).toBe(1)
  run(30)
  expect(quality.scale).toBe(1)
  run(10, 96)
  expect(quality.scale).toBe(0.55)
  run(60, 100)
  expect(quality.scale).toBeGreaterThan(0.55)
})

test('static batches drop decorative copies and preserve exact picking shapes and colors', () => {
  const group = new T.Group()
  const box = new T.BoxGeometry()
  const target = new T.Mesh(box, new T.MeshBasicMaterial({ color: 0xff0000 }))
  const trim = new T.Mesh(box, new T.MeshBasicMaterial({ color: 0x00ff00 }))
  target.position.set(0, 2, -3)
  trim.position.set(2, 2, -3)
  group.add(target, trim)
  bakeStaticGeometry(group, new Set([target]))
  expect(group.children).toHaveLength(2)
  expect(trim.parent).toBeNull()
  expect(target.visible).toBe(false)
  const ray = new T.Raycaster(new T.Vector3(0, 2, 0), new T.Vector3(0, 0, -1))
  expect(ray.intersectObject(target)[0]?.distance).toBeCloseTo(2.5)
  const merged = group.children.find((c) => c.visible) as T.Mesh
  const colors = merged.geometry.getAttribute('color')
  expect(colors.getX(0)).toBeGreaterThan(0)
  expect(colors.getY(36)).toBeGreaterThan(0)
  expect(merged.geometry.getAttribute('normal')).toBeUndefined()
  merged.geometry.dispose()
  merged.material.dispose()
  box.dispose()
})

test('costume pieces batch at moving joints', () => {
  const scene = new T.Scene()
  const shadow = new T.Texture()
  shoppers(scene, shadow)
  let count = 0
  scene.traverse((o) => {
    if (o instanceof T.Mesh && o.material.isMeshLambertMaterial) {
      count++
      expect(o.geometry.hasAttribute('color')).toBe(true)
      expect(o.geometry.hasAttribute('normal')).toBe(true)
    }
  })
  expect(count).toBe(30)
})

test('poster ranking handles additions, edits and removals without scanning the catalog on room entry', () => {
  const floor = new Floor('movie')
  const rows = Array.from(
    { length: 500 },
    (_, id) =>
      ({
        key: String(id),
        title: 'Film ' + id,
        genre: 'Drama',
        type: 'movie',
        ratingScore: id / 100,
      }) as PlexMovie,
  )
  floor.stock(rows)
  const collection = { floor, items: floor.items, order: floor.order } as Collection
  const index = createPopularityIndex(collection)
  const get = () => index.forAisle(floor.contents(0), 16)
  expect(Math.min(...get())).toBe(484)
  index.update(floor.stock([{ ...rows[0]!, ratingScore: 10 }]))
  expect(get()).toContain(0)
  index.update(floor.finish(new Set(rows.slice(1).map((r) => r.key))))
  expect(get()).not.toContain(0)
  index.update(floor.stock([{ ...rows[0]!, key: 'new', ratingScore: 10 }]))
  const visible = floor.contents(0)
  const ordered = new Proxy(floor.order, {
    get() {
      throw Error('Walking read the whole order')
    },
  })
  collection.order = ordered
  expect(index.forAisle(visible, 16)).toContain(0)
})

test('aisle artwork is incremental, upgrades only close cases and cancels on departure', () => {
  let reads = 0
  const owners: AbortSignal[] = []
  const small = new T.Texture()
  const big = new T.Texture()
  const collection = {
    posters(_ids: number[], _draw: unknown, signal: AbortSignal) {
      owners.push(signal)
    },
    tape() {
      reads++
      return { cover: small, spine: small }
    },
    largeCover(_id: number, width: number, signal: AbortSignal) {
      expect(width).toBe(320)
      owners.push(signal)
      return big
    },
  } as unknown as Collection
  const detail = new AisleDetail(collection)
  const target = new T.Mesh()
  const first = detail.picture(0, target)
  for (let i = 1; i < 10; i++) detail.picture(i, target)
  const position = new T.Vector3(5, 0, 0)
  const tick = () => detail.advance(position, () => {})
  expect(tick()).toBe(false)
  detail.activate(() => {})
  expect(tick()).toBe(true)
  expect(reads).toBeLessThanOrEqual(4)
  expect(first.cover.map).toBe(small)
  position.x = 1
  for (let i = 0; i < 24; i++) tick()
  expect(first.cover.map).toBe(big)
  position.x = 2.4
  tick()
  expect(first.cover.map).toBe(big)
  position.x = 4
  tick()
  expect(first.cover.map).toBe(small)
  expect(owners.slice(1).every((o) => o.aborted)).toBe(true)
  detail.release()
  expect(owners[0]?.aborted).toBe(true)
  expect(first.cover.map).toBeNull()
  expect(tick()).toBe(false)
  detail.activate(() => {})
  tick()
  detail.release()
  expect(tick()).toBe(false)
  expect(first.cover.visible).toBe(false)
})

test('walking schedules a single render per timestamp and stops at rest and in dialogs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 360 })
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window)
    let time = 0,
      renders = 0,
      peak = 0,
      total = 0
    window.requestAnimationFrame = (callback) =>
      request((t) => {
        if (t !== time) {
          time = t
          renders = 0
        }
        callback(t)
      })
    const gl = WebGL2RenderingContext.prototype
    const clear = gl.clear
    gl.clear = function (mask) {
      if (time) {
        total++
        peak = Math.max(peak, ++renders)
      }
      clear.call(this, mask)
    }
    Object.assign(window, { frameCounts: () => ({ total, peak }) })
  })
  await mock(page, undefined, true)
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#welcome')).toBeHidden()
  await page.keyboard.down('d')
  await expect(page.locator('#aisles span')).toContainText('Aisle 2 /', { timeout: 45000 })
  await page.keyboard.up('d')
  const counts = () => page.evaluate(() => (window as any).frameCounts())
  const idle = async () => {
    const before = await counts()
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    })
    return (await counts()).total === before.total
  }
  await expect.poll(idle, { timeout: 15000 }).toBe(true)
  const stats = await counts()
  expect(stats.total).toBeGreaterThan(20)
  expect(stats.peak).toBe(1)
  await page.locator('#people').click()
  await page.locator('#search').click()
  await expect(page.locator('#library')).toBeVisible()
  expect(await idle()).toBe(true)
})

test('grid reuses thumbnails, shares poster requests and opens a full-size inspection canvas', async ({
  page,
}) => {
  await mock(page, undefined, true)
  let requests = 0
  await page.route('**/photo/:/transcode?*', (route) => {
    requests++
    return route.fulfill({ path: 'src/assets/covers-1.webp', contentType: 'image/webp' })
  })
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#catalogStatus')).toHaveText('201 titles')
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toDataURL = () => {
      throw Error('Unexpected synchronous image encoding')
    }
    const context = CanvasRenderingContext2D.prototype
    context.drawImage = new Proxy(context.drawImage, {
      apply(draw, ctx: CanvasRenderingContext2D, args) {
        const source = args[0]
        if (source instanceof ImageBitmap) ctx.canvas.dataset.sourceWidth = String(source.width)
        return Reflect.apply(draw, ctx, args)
      },
    })
  })
  await page.locator('#search').click()
  const first = page.locator('#results canvas').first()
  await expect(first).toHaveJSProperty('width', 160)
  await first.evaluate((c) => (c.dataset.reused = 'yes'))
  await page.getByRole('searchbox').fill('Feature 1')
  await expect(first).toHaveAttribute('data-reused', 'yes')
  await page.locator('#results button').first().click()
  await expect(page.locator('.front canvas')).toHaveJSProperty('width', 416)
  await expect(page.locator('.front canvas')).toHaveJSProperty('height', 624)
  await expect(page.locator('.front canvas')).toHaveAttribute('data-source-width', /\d+/)
  // The mock atlas exceeds the compressed cache limit. Reopening the case
  // must still decode an inspection-sized source from the shared request.
  await page.keyboard.press('Escape')
  await expect(page.locator('.front canvas')).toHaveCount(0)
  await page.locator('#results button').first().click()
  await expect(page.locator('.front canvas')).toHaveAttribute('data-source-width', '416')
  await page.keyboard.press('Escape')
  await expect(page.locator('.front canvas')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('#results canvas')).toHaveCount(0)
  expect(requests).toBe(1)
})
