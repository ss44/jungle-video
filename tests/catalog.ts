import { expect, type Page } from '@playwright/test'

export async function openCatalog(page: Page) {
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
  if (!(await page.locator('#library').isVisible())) {
    const preview = page.locator('#previewBrowse')
    if (await preview.isVisible()) await preview.click()
    else if (await page.locator('#search').isVisible()) await page.locator('#search').click()
  }
  await expect(page.locator('#library')).toBeVisible()
}
