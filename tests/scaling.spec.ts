import { test, expect, type Page } from '@playwright/test'
import { mock } from './plex-mock'

async function chooseServer(page: Page) {
  await page.locator('#authorize').click()
  await page.locator('#options').getByText('Shared cinema', { exact: true }).click()
}
const films = '**/library/sections/1/all?*'
const rows = (size: number, offset = 0) =>
  Array.from({ length: size }, (_, i) => ({
    ratingKey: String(i + offset + 1),
    title: 'Film ' + (i + offset + 1),
    Genre: [{ tag: 'Comedy' }],
  }))

test('open the first aisle while importing, jump to an edition, reconcile additions and removals', async ({
  page,
}) => {
  test.setTimeout(90000)
  await mock(page, undefined, true)
  let resume!: () => void
  const pending = new Promise<void>((resolve) => {
    resume = resolve
  })
  let refresh = false
  const duplicates = ['Theatrical', 'Extended'].map((editionTitle, i) => ({
    ratingKey: String(48 + i),
    title: 'Twins',
    editionTitle,
    Genre: [{ tag: 'Drama' }],
  }))
  await page.route(films, async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('X-Plex-Container-Start'))
    if (offset && !refresh) await pending
    const Metadata = refresh
      ? [duplicates[1], ...rows(46), ...rows(1, 98)]
      : offset
        ? duplicates
        : rows(47)
    await route.fulfill({ json: { MediaContainer: { totalSize: refresh ? 48 : 49, Metadata } } })
  })
  await chooseServer(page)
  await expect(page.locator('#stockStatus')).toContainText('47 of 49')
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Film 3')
  await page.locator('#return').click()
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Twins')
  await expect(page.locator('#results button')).toHaveCount(0)
  resume()
  await expect(page.locator('#results button')).toHaveCount(2)
  await expect(page.locator('#directory option').last()).toContainText('Drama')
  await page.getByText('Theatrical').click()
  await expect(page.locator('#locate')).toContainText('Aisle 1 · Shelf C · Row 3')
  await page.locator('#locate').click()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inspect')).toBeVisible()
  await expect(page.locator('.meta')).toContainText('Theatrical')
  await expect(page.locator('#watch')).toHaveAttribute('href', /%2F48$/)
  await page.locator('#return').click()
  await page.locator('#openDirectory').click()
  await page.locator('#directory').selectOption('1')
  await expect(page.locator('#aisles')).toContainText('Aisle 2 / 2')
  await page.locator('#search').click()
  refresh = true
  await page.locator('#refresh').click()
  await expect(page.locator('#catalogStatus')).toHaveText('48 titles')
  await expect(page.locator('#aisles')).toBeHidden()
  await page.getByRole('searchbox').fill('Twins')
  await expect(page.locator('#results button')).toHaveCount(1)
  await page.getByText('Extended').click()
  await expect(page.locator('#locate')).toContainText('Aisle 1 · Shelf C · Row 3')
  await page.locator('#locate').click()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inspect')).toBeVisible()
  await expect(page.locator('#watch')).toHaveAttribute('href', /%2F49$/)
})

test('keep partial results after failure and cancel a pending retry on server switch', async ({
  page,
}) => {
  await mock(page, undefined, true)
  let attempts = 0
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(films, async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('X-Plex-Container-Start'))
    if (offset && ++attempts === 1) return route.abort()
    if (offset) await pending
    await route.fulfill({ json: { MediaContainer: { totalSize: 20, Metadata: rows(10, offset) } } })
  })
  await chooseServer(page)
  await expect(page.locator('#stockStatus')).toContainText('incomplete')
  await page.locator('#search').click()
  await expect(page.locator('#results button')).toHaveCount(10)
  await page.locator('#refresh').click()
  await expect.poll(() => attempts).toBe(2)
  await page.locator('#library .close').click()
  await page.locator('#plex').click()
  await page.locator('#options').getByText('Home', { exact: true }).click()
  await page.getByText('Try local network').click()
  await expect(page.locator('#account')).toBeHidden()
  release()
  await page.locator('#search').click()
  await expect(page.locator('#catalogStatus')).toHaveText('1 title')
  await expect(page.locator('#results button')).toHaveText('Weekend TV')
})

test('catalog-only browsers can refresh and search editions without 3D controls', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null
      return get.call(this, type, ...args)
    }
  })
  await mock(page, undefined, true)
  let edition = 'Festival cut'
  await page.route(films, (route) =>
    route.fulfill({
      json: {
        MediaContainer: { Metadata: [{ ratingKey: '12', title: 'Winter', editionTitle: edition }] },
      },
    }),
  )
  await chooseServer(page)
  await expect(page.locator('#directory')).toBeHidden()
  await expect(page.locator('#results button')).toContainText(edition)
  edition = 'Extended'
  await page.getByRole('searchbox').fill(edition)
  await expect(page.locator('#results button')).toHaveCount(0)
  await page.locator('#refresh').click()
  await page.locator('#results button').click()
  await expect(page.locator('#locate')).toBeHidden()
  await expect(page.locator('.meta')).toContainText(edition)
  await expect(page.locator('#watch')).toHaveAttribute('href', /%2F12$/)
})

test('teleport across turns, then locate a case on an angled shelf', async ({ page }) => {
  await mock(page, undefined, true)
  await page.route(films, (route) =>
    route.fulfill({ json: { MediaContainer: { Metadata: rows(192).reverse() } } }),
  )
  await chooseServer(page)
  await expect(page.locator('#catalogStatus')).toHaveText('192 titles')
  await page.locator('#teleport').click()
  await page.locator('#destination').selectOption('3')
  await page.getByRole('button', { name: /Shelf B/ }).click()
  await expect(page.locator('#aisles')).toContainText('Aisle 4 / 4')
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Film 175')
  await page.locator('#results button').click()
  await expect(page.locator('#locate')).toContainText('Aisle 4 · Shelf C · Row 1')
  await page.locator('#locate').click()
  await page.keyboard.press('Enter')
  await expect(page.locator('#inspect h1')).toHaveText('Film 175')
})
