import { expect, type Page } from '@playwright/test'

export async function openCatalog(page: Page) {
  await expect(page.locator('#store:not(.demo-preview)')).toBeVisible({ timeout: 15000 })
  const catalog = page.getByRole('dialog', { name: 'Search titles' })
  if (!(await catalog.isVisible())) await page.getByRole('button', { name: 'Search titles' }).click()
  await expect(catalog).toBeVisible()
}
