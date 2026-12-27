import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'

const homepage = 'https://junglevideo.netlify.app/'
const title = 'Jungle Video | A 3D Video Store for Plex'
const description =
  'Browse your Plex movies and TV shows in a retro 3D video rental store. Walk the aisles, flip VHS cases, and find your next watch.'
const shareImage = new URL('social-card.jpg', homepage)
const dist = pathToFileURL(`${resolve('dist')}/`)

test.use({ javaScriptEnabled: false })

test('the built home page exposes sharing metadata and a GitHub link without JavaScript', async ({
  page,
}) => {
  await page.goto(new URL('index.html', dist).href)
  await expect(page).toHaveTitle(title)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', homepage)
  await expect(page.locator('link[rel="icon"][type="image/png"]')).toHaveJSProperty(
    'href',
    new URL('favicon.png', dist).href,
  )
  for (const [selector, value] of [
    ['name="description"', description],
    ['name="robots"', 'index, follow, max-image-preview:large'],
    ['property="og:type"', 'website'],
    ['property="og:site_name"', 'Jungle Video'],
    ['property="og:url"', homepage],
    ['property="og:title"', title],
    ['property="og:description"', description],
    ['property="og:image"', shareImage.href],
    ['property="og:image:width"', '1200'],
    ['property="og:image:height"', '630'],
    ['name="twitter:card"', 'summary_large_image'],
    ['name="twitter:title"', title],
    ['name="twitter:description"', description],
    ['name="twitter:image"', shareImage.href],
  ]) {
    await expect(page.locator(`meta[${selector}]`)).toHaveAttribute('content', value)
  }
  const structuredData = await page.locator('script[type="application/ld+json"]').textContent()
  expect(JSON.parse(structuredData ?? '{}')).toMatchObject({
    '@type': 'WebSite',
    name: 'Jungle Video',
    url: homepage,
    mainEntity: { '@type': 'WebApplication', description, image: shareImage.href },
  })
  await expect(page.getByRole('heading', { name: 'Your Plex library in a video store' })).toBeVisible()
  const github = page.getByRole('link', { name: 'View on GitHub', exact: true })
  await expect(github).toBeVisible()
  await expect(github).toHaveAttribute('href', 'https://github.com/ss44/jungle-video')
  await expect(page.locator('#loading')).toBeHidden()
})

test('the build ships the crawler files and a full-size share image', async ({ page }) => {
  const robots = readFileSync(new URL('robots.txt', dist), 'utf8')
  const sitemap = readFileSync(new URL('sitemap.xml', dist), 'utf8')
  expect(robots).toContain(`Sitemap: ${new URL('sitemap.xml', homepage).href}`)
  expect(sitemap).toContain(`<loc>${homepage}</loc>`)

  await page.goto(new URL(shareImage.pathname.slice(1), dist).href)
  await expect(page.locator('img')).toHaveJSProperty('naturalWidth', 1200)
  await expect(page.locator('img')).toHaveJSProperty('naturalHeight', 630)
})
