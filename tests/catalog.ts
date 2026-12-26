import { expect, type Page } from '@playwright/test'

export async function openCatalog(page: Page) {
  // Without WebGL, the loading panel explains the fallback and the catalog opens automatically.
  await page.locator('#loading[hidden], #store.no-webgl').waitFor({ state: 'attached', timeout: 15000 })
  if (!(await page.locator('#store.no-webgl').count())) await page.keyboard.press('/')
  await expect(page.locator('#library')).toBeVisible()
}
