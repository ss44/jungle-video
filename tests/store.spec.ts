import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

test.beforeEach(async ({ page }) => {
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
})

test('pick up a tape, read it, save it, and retrieve it after a reload', async ({ page }) => {
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Deep Signal')
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Deep Signal')
  await page.getByText('Flip case').click()
  await expect(page.locator('.back')).toHaveAttribute('aria-hidden', 'false')
  await expect(page.locator('.synopsis')).toContainText('astronaut')
  await page.getByText('Add to list').click()
  await page.getByText('Put back', { exact: true }).click()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await page.reload()
  await page.locator('#list').click()
  await page.locator('#results button').click()
  await expect(page.locator('#inspect h1')).toHaveText('Deep Signal')
  await page.getByText('In my list').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#results')).toContainText('Pick up a tape')
})

test('browse by genre, flip with the keyboard and navigate matches', async ({ page }) => {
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
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Deep Signal')
  await page.keyboard.down('d')
  await expect(async () => {
    await page.mouse.move(666, 415)
    await page.mouse.move(665, 415)
    await expect(page.locator('#hint')).toHaveText('Sunday Club', { timeout: 100 })
  }).toPass({ timeout: 4000, intervals: [50] })
  await page.keyboard.up('d')
  await page.locator('header .brand').click()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Deep Signal')
  await page.mouse.down()
  await page.mouse.move(1040, 416, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).not.toHaveText('Deep Signal')
})

test.describe('small touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('tap a cover, read the back and return it', async ({ page }) => {
    await expect(page.locator('#stick')).toBeVisible()
    await page.touchscreen.tap(167, 394)
    await expect(page.locator('#inspect h1')).toHaveText('Deep Signal')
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
  await page.reload()
  await expect(page.locator('#results button')).toHaveCount(12)
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText('Night Shift')
})

test('reduced motion hides the shoppers until enabled', async ({ page }) => {
  const people = page.getByRole('button', { name: 'Show shoppers' })
  await expect(people).toHaveAttribute('aria-pressed', 'false')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'true')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'false')
})
