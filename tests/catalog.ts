import { expect, type Page } from '@playwright/test'

export async function openCatalog(page: Page) {
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
  if (!(await page.locator('#library').isVisible())) await page.locator('#search').click()
  await expect(page.locator('#library')).toBeVisible()
}
