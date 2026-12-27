import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mock } from './plex-mock'

async function openStore(page: Page) {
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
}

test('teleport map navigates shuffled demo sections and distant Plex aisles', async ({ page }) => {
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

test('clicking the stationary clerk’s face opens a staff pick with shoppers hidden', async ({
  page,
}) => {
  await openStore(page)
  await expect(page.locator('#people')).toHaveAttribute('aria-pressed', 'false')

  // Turn from New Releases toward the returns desk, then click above the clerk’s vest.
  await page.mouse.move(350, 450)
  await page.mouse.down()
  await page.mouse.move(1048, 450)
  await page.mouse.up()
  await page.mouse.move(720, 353)
  await expect(page.locator('#hint')).toHaveText('Ask the clerk for a pick')
  await page.mouse.click(720, 353)
  await expect(page.getByRole('dialog', { name: 'Jo’s Staff Pick' })).toBeVisible()
  await expect(page.locator('#clerkQuote')).not.toBeEmpty()
})

test('clerk interaction, independent motion & sound settings, and larger labels work without removed UI', async ({
  page,
}) => {
  await openStore(page)

  // Ask clerk for a pick and inspect the suggested tape.
  await page.locator('#askClerk').click()
  await expect(page.locator('#clerkDialog')).toBeVisible()
  await expect(page.locator('#clerkQuote')).not.toBeEmpty()
  await page.locator('#clerkAnother').click()
  await page.locator('#clerkInspect').click()
  await expect(page.locator('#inspect')).toBeVisible()
  await page.keyboard.press('Escape')

  // Open settings: verify audio starts muted, motion & audio are independently controllable.
  await page.locator('#openSettings').click()
  await expect(page.locator('#settings')).toBeVisible()
  await expect(page.locator('#settingAmbient')).not.toBeChecked()
  await expect(page.locator('#settingEffects')).not.toBeChecked()

  await page.locator('#settingAmbient').check()
  await page.locator('#settingEffects').check()
  await page.locator('#settingVolume').fill('75')
  await page.locator('#settingVolume').dispatchEvent('input')
  await expect(page.locator('#volumeValue')).toHaveText('75%')

  // Motion remains off under reduced motion even while audio is enabled.
  await expect(page.locator('#settingShoppers')).not.toBeChecked()
  await page.locator('#settingShoppers').check()
  await expect(page.locator('#people')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#settingAmbient').uncheck()
  await expect(page.locator('#people')).toHaveAttribute('aria-pressed', 'true')

  // Look sensitivity, larger labels, high contrast, and removed catalog-only / diagnostics controls.
  await page.locator('#settingSensitivity').fill('1.8')
  await page.locator('#settingSensitivity').dispatchEvent('input')
  await expect(page.locator('#sensitivityValue')).toHaveText('1.8×')
  await page.locator('#settingLargeLabels').check()
  await expect(page.locator('body')).toHaveClass(/large-labels/)
  await page.locator('#settingHighContrast').check()
  await expect(page.locator('body')).toHaveClass(/high-contrast/)
  await expect(page.locator('#viewMode')).toHaveCount(0)
  await expect(page.locator('#settingCatalogMode')).toHaveCount(0)
  await expect(page.locator('#settingPerf')).toHaveCount(0)
  await expect(page.locator('#copyDiag')).toHaveCount(0)
  await expect(page.locator('#clearDiag')).toHaveCount(0)
  await expect(page.locator('#diagSummary')).toHaveCount(0)
  await page.locator('#settings .close').click()
})

test('handles long titles, translated metadata, right-to-left text, and safe shared shelf invites', async ({
  page,
}) => {
  await mock(page, undefined, true)
  const longTitle =
    'A Very Long Extraordinary Retro Video Store Anthology Title That Exceeds Normal Shelf Widths Edition'
  const rtlTitle = 'فيلم الليل السريع'
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          totalSize: 2,
          Metadata: [
            {
              ratingKey: '501',
              title: longTitle,
              year: 1995,
              Genre: [{ tag: 'Drama' }],
              Guid: [{ id: 'imdb://tt0113277' }],
              summary: 'An exceptionally descriptive synopsis for overflow testing.',
            },
            {
              ratingKey: '502',
              title: rtlTitle,
              year: 2024,
              Genre: [{ tag: 'دراما' }],
              Guid: [{ id: 'tmdb://693134' }],
              summary: 'قصة سينمائية باللغة العربية لاختبار العرض من اليمين إلى اليسار.',
            },
          ],
        },
      },
    }),
  )
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })

  await page.locator('#search').click()
  await expect(page.locator('#results button')).toHaveCount(2)
  await page.getByRole('searchbox').fill('الليل')
  await expect(page.locator('#results button')).toHaveCount(1)
  await expect(page.locator('#results button').first()).toHaveAttribute('dir', 'auto')
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText(rtlTitle)
  await expect(page.locator('#inspect h1')).toHaveAttribute('dir', 'auto')
  await page.locator('#save').click()
  await page.locator('#return').click()

  // Generate a privacy-safe invite link from My List and verify zero secrets/tokens leak.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'My List' }).click()
  await page.locator('#shareInvite').click()
  await expect(page.locator('#inviteOutput')).toBeVisible()
  const inviteText = (await page.locator('#inviteOutput').textContent()) ?? ''
  expect(inviteText).not.toMatch(/test-account|test-shared|shared-id/)
})

test('Plex sections fetch popular wall posters from their category and teleport cleanly across varied floorplans', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const posterUrls: string[] = []
  await page.addInitScript(() => {
    // Start deterministically in Action on Aisle 1 to verify Aisle 1 wall posters fetch from Aisle 2.
    Math.random = () => 0.1
  })
  await mock(page, undefined, true)
  // Create 2 aisles: 48 low-rated Action movies on Aisle 1, 12 top-rated Action movies on
  // Aisle 2 Shelf A (so Aisle 1 wall posters fetch from them), plus 12 Sci-Fi movies on Aisle 2 Shelf B.
  const metadata = [
    ...Array.from({ length: 60 }, (_, i) => {
      const key = String(1000 + i)
      const highPop = i >= 48
      return {
        ratingKey: key,
        title: highPop ? `Zeta Blockbuster ${i}` : `Action Film ${String(i + 1).padStart(2, '0')}`,
        year: highPop ? 2024 : 1995,
        Genre: [{ tag: 'Action' }],
        audienceRating: highPop ? 9.6 : 4.5,
        thumb: `/library/metadata/${key}/thumb/1`,
      }
    }),
    ...Array.from({ length: 12 }, (_, i) => ({
      ratingKey: String(1100 + i),
      title: `Sci-Fi Odyssey ${i + 1}`,
      year: 1997,
      Genre: [{ tag: 'Sci-Fi' }],
      audienceRating: 7.2,
      thumb: `/library/metadata/${1100 + i}/thumb/1`,
    })),
  ]
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({ json: { MediaContainer: { totalSize: metadata.length, Metadata: metadata } } }),
  )
  await page.route('**/photo/:/transcode?*', (route) => {
    posterUrls.push(route.request().url())
    return route.fulfill({ path: 'src/assets/covers-1.webp', contentType: 'image/webp' })
  })

  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })

  // Aisle 1 wall posters should fetch high-popularity Action posters (keys 1048..1059)
  // even though those tapes are shelved on Aisle 2.
  await expect.poll(() => posterUrls.some((u) => /%2F10(?:4[89]|5\d)%2Fthumb/.test(u))).toBe(true)

  // One-click Teleport directly to Sci-Fi on Aisle 2 (varied orthogonal floorplan)
  // without "Shelf A/B/C" labels.
  await page.keyboard.press('m')
  const categoryButtons = page.locator('#destinations button')
  await expect(categoryButtons).toHaveCount(2)
  await expect(page.locator('#destinations')).not.toContainText(/Shelf [A-C]/i)
  await categoryButtons.filter({ hasText: 'Sci-Fi' }).click()
  await expect(page.locator('#travel')).toBeHidden()
  await expect(page.locator('#aisles')).toContainText('Aisle 2 / 2')
  expect(errors).toEqual([])
})

test('initial Plex load drops into a random genre aisle across multi-genre libraries', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // Deterministic high roll so randomGenreSpot picks a later genre (Sci-Fi, not Action).
    Math.random = () => 0.92
  })
  await mock(page, undefined, true)
  const genres = ['Action', 'Comedy', 'Horror', 'Sci-Fi']
  const metadata = genres.flatMap((genre, gIdx) =>
    Array.from({ length: 48 }, (_, i) => ({
      ratingKey: String(gIdx * 100 + i + 1),
      title: `${genre} Movie ${String(i + 1).padStart(2, '0')}`,
      year: 1995,
      Genre: [{ tag: genre }],
    })),
  )
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({ json: { MediaContainer: { totalSize: metadata.length, Metadata: metadata } } }),
  )
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#aisles')).toContainText('Aisle 4 / 4')
})

test('teleport lists only categories for one-click navigation instead of raw aisles', async ({
  page,
}) => {
  // In the alcove the camera lands closer to the showcase behind it than to the rear shelf.
  await page.addInitScript(() => {
    Math.random = () => 0.35
  })
  await mock(page, undefined, true)
  const metadata = [
    ...Array.from({ length: 60 }, (_, i) => ({
      ratingKey: String(2000 + i),
      title: `Action ${String(i + 1).padStart(2, '0')}`,
      year: 1995,
      Genre: [{ tag: 'Action' }],
    })),
    ...Array.from({ length: 10 }, (_, i) => ({
      ratingKey: String(2100 + i),
      title: `Comedy ${i + 1}`,
      year: 1994,
      Genre: [{ tag: 'Comedy' }],
    })),
    ...Array.from({ length: 50 }, (_, i) => ({
      ratingKey: String(2200 + i),
      title: `Sci-Fi ${String(i + 1).padStart(2, '0')}`,
      year: 1996,
      Genre: [{ tag: 'Sci-Fi' }],
    })),
  ]
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({ json: { MediaContainer: { totalSize: metadata.length, Metadata: metadata } } }),
  )

  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })

  // Open Teleport: shows only the 3 categories as direct one-click buttons (no aisle dropdown).
  await page.keyboard.press('m')
  await expect(page.locator('#travel select')).toHaveCount(0)
  const buttons = page.locator('#destinations button')
  await expect(buttons).toHaveCount(3)
  const labels = await buttons.allTextContents()
  expect(labels[0]).toContain('Action')
  expect(labels[1]).toContain('Comedy')
  expect(labels[2]).toContain('Sci-Fi')
  for (const text of labels) expect(text).not.toMatch(/\bAisle\s+\d+/i)
  await expect(page.locator('#destinations button[aria-current="location"]')).toHaveText(
    /Action|Comedy|Sci-Fi/,
  )

  // One click teleports directly to Sci-Fi on Aisle 2.
  await buttons.filter({ hasText: 'Sci-Fi' }).click()
  await expect(page.locator('#travel')).toBeHidden()
  await expect(page.locator('#aisles')).toContainText('Aisle 2 / 3')

  // Re-opening Teleport marks Sci-Fi as the current location; one click jumps to Comedy.
  await page.locator('#teleport').click()
  await expect(page.locator('#destinations button[aria-current="location"]')).toContainText('Sci-Fi')
  await buttons.filter({ hasText: 'Comedy' }).click()
  await expect(page.locator('#travel')).toBeHidden()
  await expect(page.locator('#aisles')).toContainText('Aisle 2 / 3')
})
