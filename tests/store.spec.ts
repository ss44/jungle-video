import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

async function openStore(page: Page) {
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
}

test('pick up a tape, read it, save it, and retrieve it after a reload', async ({ page }) => {
  await openStore(page)
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Hard Stop')
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Hard Stop')
  await page.getByText('Flip case').click()
  await expect(page.locator('.back')).toHaveAttribute('aria-hidden', 'false')
  await expect(page.locator('.synopsis')).toContainText('explosives')
  await page.getByText('Add to list').click()
  await page.getByText('Put back', { exact: true }).click()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await page.reload()
  await page.locator('#list').click()
  await page.locator('#results button').click()
  await expect(page.locator('#inspect h1')).toHaveText('Hard Stop')
  await page.getByText('In my list').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#results')).toContainText('Pick up a tape')
})

test('browse by genre, flip with the keyboard and navigate matches', async ({ page }) => {
  await openStore(page)
  await page.keyboard.press('/')
  await expect(page.locator('#results button')).toHaveCount(12)
  await page.getByRole('searchbox').fill('horror')
  await expect(page.locator('#results button')).toHaveCount(2)
  await page.getByText('The Hollow', { exact: true }).click()
  await page.keyboard.press('f')
  await expect(page.locator('#case')).toHaveClass('flipped')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#inspect h1')).toHaveText('Cursed')
  await expect(page.locator('#case')).not.toHaveClass('flipped')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('walking and looking change which tapes can be reached, logo resets view', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
  await openStore(page)
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Hard Stop')
  // Move a single case width in simulated time. Polling the mouse while holding
  // D can skip the whole tape on a slow software renderer.
  await page.keyboard.down('d')
  for (let frame = 0; frame < 4; frame++) await page.clock.fastForward(60)
  await page.keyboard.up('d')
  await page.clock.resume()
  await page.mouse.move(666, 415)
  await expect(page.locator('#hint')).toHaveText('Night Shift')
  await page.locator('header .brand').click()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Hard Stop')
  await page.mouse.down()
  await page.mouse.move(1040, 416, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).not.toHaveText('Hard Stop')
})

test.describe('small touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('tap a cover, read the back and return it', async ({ page }) => {
    await openStore(page)
    await expect(page.locator('#stick')).toBeVisible()
    await page.touchscreen.tap(167, 394)
    await expect(page.locator('#inspect h1')).toHaveText('Hard Stop')
    await expect(page.locator('#case')).not.toHaveClass('flipped')
    await page.locator('#case').tap()
    await expect(page.locator('#case')).toHaveClass('flipped')
    await page.locator('#return').tap()
    await expect(page.locator('#inspect')).toBeHidden()
  })
})

test('can still browse and inspect movies without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null
      return original.call(this, type, ...args)
    }
  })
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#results button')).toHaveCount(12)
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText('Night Shift')
})

test('reduced motion hides the shoppers until enabled', async ({ page }) => {
  await openStore(page)
  const people = page.getByRole('button', { name: 'Show shoppers' })
  await expect(people).toHaveAttribute('aria-pressed', 'false')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'true')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'false')
})

test('the map teleports to each shuffled demo section and returns to New Releases', async ({ page }) => {
  await openStore(page)
  await page.keyboard.press('m')
  const destinations = page.locator('#destinations button')
  await expect(destinations).toHaveCount(7)
  await expect(page.locator('#travel canvas')).toBeVisible()
  await destinations.filter({ hasText: 'Action' }).click()
  await expect(page.locator('#travel')).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inspect h1')).toHaveText(/Hard Stop|Night Shift|Raptor Island|Tidal Force/)
  await page.keyboard.press('Escape')
  await page.locator('#teleport').click()
  await destinations.first().click()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Hard Stop')
})
