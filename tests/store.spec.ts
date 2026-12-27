import { test, expect, type Page } from '@playwright/test'
import { openCatalog } from './catalog'
import { mock } from './plex-mock'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

async function openStore(page: Page) {
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
}

test('Jungle Video branding works in the portable store and at narrow widths', async ({ page }) => {
  await openStore(page)
  await expect(page).toHaveTitle('Jungle Video')
  const home = page.getByRole('button', { name: 'Jungle Video, return to New Releases' })
  const logo = home.locator('img')
  await expect(logo).toHaveJSProperty('complete', true)
  const wordmark = await logo.evaluate((img) => (img as HTMLImageElement).currentSrc)
  expect(wordmark).toMatch(/^data:/)
  await expect(page.locator('#loading img')).toHaveJSProperty('currentSrc', wordmark)
  await expect(page.locator('.band')).toContainText('JUNGLE VIDEO')

  await page.setViewportSize({ width: 320, height: 720 })
  const favicon = await page
    .locator('link[rel="icon"]')
    .evaluate((link) => (link as HTMLLinkElement).href)
  expect(favicon).not.toBe(wordmark)
  await expect(logo).toHaveJSProperty('currentSrc', favicon)
  await expect(home).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Sign in with Plex' })).toBeInViewport({ ratio: 1 })
})

test('preview lets guests pick up and read a fictional tape with a Plex sign-in prompt', async ({
  page,
}) => {
  await openStore(page)
  await expect(page.locator('#previewSignIn')).toBeVisible()
  for (const control of [
    '#search',
    '#list',
    '#openSettings',
    '#screen',
    '#controls',
    '#askClerk',
    '#people',
  ]) {
    await expect(page.locator(control)).toBeHidden()
  }
  await page.keyboard.press('/')
  await expect(page.locator('#library')).toBeHidden()
  await page.mouse.move(665, 415)
  await expect(page.locator('#hint')).toHaveText('Hard Stop')
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Hard Stop')
  await page.getByText('Flip case').click()
  await expect(page.locator('.back')).toHaveAttribute('aria-hidden', 'false')
  await expect(page.locator('.synopsis')).toContainText('explosives')
  await expect(page.locator('#save')).toBeHidden()
  await expect(page.locator('#next')).toBeHidden()
  await expect(page.locator('#tapeSignIn')).toBeVisible()
  await page.getByText('Put back', { exact: true }).click()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await expect(page.locator('#previewSignIn')).toBeVisible()
})

test('a wall poster highlights and opens its matching cassette for inspection', async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0.1
  })
  await openStore(page)
  // Turn toward the poster just left of the returns counter in the classic layout.
  await page.mouse.move(178, 429)
  await page.mouse.down()
  await page.mouse.move(720, 450)
  await page.mouse.up()
  await expect(page.locator('#inspect')).toBeHidden()
  // The counter obscures the bottom left corner of the poster.
  await page.mouse.move(690, 540)
  await expect(page.locator('#hint')).toBeHidden()
  await page.mouse.move(721, 450)
  await expect(page.locator('#hint')).toHaveText('Sunday Club')
  await expect(page.locator('#world')).toHaveCSS('cursor', 'pointer')
  await page.mouse.click(721, 450)
  await expect(page.locator('#inspect h1')).toHaveText('Sunday Club')
  await page.getByText('Flip case').click()
  await expect(page.locator('.synopsis')).toContainText('country club')
  await page.locator('#return').click()
  await expect(page.locator('#inspect')).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inspect')).toBeVisible()
  await expect(page.locator('#inspect h1')).toHaveText('Sunday Club')
})

test('browse by genre, flip with the keyboard and navigate matches', async ({ page }) => {
  await mock(page, undefined, true)
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          Metadata: [
            { ratingKey: '10', title: 'Deep Signal', Genre: [{ tag: 'Sci-Fi' }] },
            { ratingKey: '11', title: 'The Hollow', Genre: [{ tag: 'Horror' }] },
            { ratingKey: '12', title: 'Cursed', Genre: [{ tag: 'Horror' }] },
          ],
        },
      },
    }),
  )
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden()
  await expect(page.locator('#search')).toHaveAttribute('aria-label', 'Search titles')
  await openCatalog(page)
  await expect(page.getByRole('dialog', { name: 'Search titles' })).toBeVisible()
  await expect(page.locator('#results button')).toHaveCount(3)
  await page.getByRole('searchbox').fill('no matching title')
  await expect(page.getByText('No titles found. Try another title, genre or filter.')).toBeVisible()
  await page.getByRole('searchbox').fill('horror')
  await expect(page.locator('#results button')).toHaveCount(2)
  await page.getByText('The Hollow', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Previous title' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next title' })).toBeVisible()
  await page.keyboard.press('f')
  await expect(page.locator('#case')).toHaveClass('flipped')
  await page.keyboard.press('ArrowLeft')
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
  await expect(page.locator('#previewSignIn')).toBeVisible()
  await openCatalog(page)
  await expect(page.locator('#results button')).toHaveCount(12)
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText('Night Shift')
})

test('reduced motion hides the shoppers until enabled', async ({ page }) => {
  await mock(page, undefined, true)
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden()
  const people = page.getByRole('button', { name: 'Show shoppers' })
  await expect(people).toHaveAttribute('aria-pressed', 'false')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'true')
  await people.click()
  await expect(people).toHaveAttribute('aria-pressed', 'false')
})
