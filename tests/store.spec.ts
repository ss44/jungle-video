import { test, expect, type Page } from '@playwright/test'
import { openCatalog } from './catalog'
import { mock } from './plex-mock'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

async function openStore(page: Page) {
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
}

test('Jungle Video branding works in the portable store and at narrow widths', async ({ page }) => {
  await openStore(page)
  await expect(page).toHaveTitle('Jungle Video')
  const home = page.locator('header .brand')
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

test('the welcome panel offers sign-in before guests can browse', async ({ page }) => {
  await openStore(page)
  await expect(page.locator('#welcome').getByRole('button')).toHaveText(['Sign in with Plex'])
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
})

test('the welcome screen gives a hands-free tour when motion is enabled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openStore(page)
  await expect(page.getByRole('heading', { name: 'Hey, movie lover.' })).toBeVisible()
  await expect(page.locator('#welcome')).toContainText('browse your Plex servers')
  await expect(page.locator('#world')).toHaveJSProperty('inert', true)
  const before = await storeView(page)
  await expect.poll(() => storeView(page)).not.toEqual(before)
})

async function storeView(page: Page) {
  // Sample high enough in the scene that passing shoppers cannot affect it.
  const frame = await page.screenshot({ clip: { x: 520, y: 115, width: 380, height: 170 } })
  return createHash('sha256').update(frame).digest('hex')
}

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
  await page.getByRole('button', { name: 'Search titles' }).click()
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

test('the camera stays still with reduced motion and Plex hands over the controls', async ({ page }) => {
  await mock(page, undefined, true)
  await page.locator('#account .close').click()
  await expect(page.locator('#welcome')).toBeVisible()
  const shade = page.locator('#store .shade')
  await expect(shade).toHaveCSS('background-color', 'rgba(48, 48, 48, 0.6)')
  const preview = await storeView(page)
  await page.keyboard.press('d', { delay: 250 })
  await page.mouse.move(665, 415)
  await page.mouse.down()
  await page.mouse.move(1040, 416, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#hint')).toBeHidden()
  expect(await storeView(page)).toEqual(preview)

  await page.locator('#previewSignIn').click()
  await page.locator('#authorize').click()
  await expect(page.getByText('Shared cinema', { exact: true })).toBeVisible()
  await expect(page.locator('#world')).toHaveJSProperty('inert', true)
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#welcome')).toBeHidden()
  await expect(shade).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('#world')).toBeFocused()
  await expect(page.locator('#world')).toHaveJSProperty('inert', false)
  await page.locator('header .brand').click()
  const atHome = await storeView(page)
  await page.keyboard.press('d', { delay: 250 })
  await expect.poll(() => storeView(page)).not.toEqual(atHome)
  await page.locator('header .brand').click()
  await expect.poll(() => storeView(page)).toEqual(atHome)
  // Turn toward the wall poster to the right of the entrance directory.
  await page.mouse.move(1000, 416)
  await page.mouse.down()
  await page.mouse.move(503, 416, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#inspect')).not.toBeVisible()
  await expect.poll(() => storeView(page)).not.toEqual(atHome)
  await page.mouse.move(720, 450)
  const hint = page.locator('#hint')
  await expect(hint).toHaveText(/^Feature \d+$/)
  await expect(page.locator('#world')).toHaveCSS('cursor', 'pointer')
  const featured = await hint.textContent()
  await page.mouse.click(720, 450)
  await expect(page.locator('#inspect h1')).toHaveText(featured ?? '')
})

test.describe('small touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('the welcome screen fits on touch screens and guests can tap to sign in', async ({ page }) => {
    await openStore(page)
    await expect(page.locator('#previewSignIn')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#stick')).toBeHidden()
    await page.locator('#previewSignIn').tap()
    await expect(page.getByRole('dialog', { name: 'Sign in with Plex' })).toBeVisible()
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
  await mock(page, undefined, true)
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await openCatalog(page)
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText('Feature 1')
  await page.getByText('Flip case').click()
  await expect(page.locator('.synopsis')).toHaveText('Test summary')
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
