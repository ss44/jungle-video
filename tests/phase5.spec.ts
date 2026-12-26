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

test('clerk interaction, independent motion & sound settings, catalog-only mode, and larger labels work', async ({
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

  // Look sensitivity, larger labels, high contrast, and catalog-only mode toggle.
  await page.locator('#settingSensitivity').fill('1.8')
  await page.locator('#settingSensitivity').dispatchEvent('input')
  await expect(page.locator('#sensitivityValue')).toHaveText('1.8×')
  await page.locator('#settingLargeLabels').check()
  await expect(page.locator('body')).toHaveClass(/large-labels/)
  await page.locator('#settingHighContrast').check()
  await expect(page.locator('body')).toHaveClass(/high-contrast/)
  await page.locator('#settings .close').click()

  // Toggle non-3D catalog mode directly from header and verify browsing works without walking.
  await page.locator('#viewMode').click()
  await expect(page.locator('#store')).toHaveClass(/catalog-mode/)
  await expect(page.locator('#library')).toBeVisible()
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('#library .close').click()
  await page.locator('#viewMode').click()
  await expect(page.locator('#store')).not.toHaveClass(/catalog-mode/)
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
