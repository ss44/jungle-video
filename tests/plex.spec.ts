import { test, expect, type Page } from '@playwright/test'

const start = 'https://store.example/'
const account = 'test-account',
  serverKey = 'test-shared'
const host = 'https://remote.example'
const devices = [
  {
    name: 'Shared cinema',
    owned: false,
    provides: 'server',
    clientIdentifier: 'shared-id',
    accessToken: serverKey,
    connections: [
      { uri: 'http://insecure.example', local: true },
      { uri: 'https://wrong.example', local: true },
      { uri: host, local: false },
    ],
  },
  { name: 'Player', provides: 'player', accessToken: 'not-a-server', clientIdentifier: 'client' },
  {
    name: 'Home',
    owned: true,
    provides: 'server,player',
    clientIdentifier: 'my-id',
    accessToken: 'test-home',
    connections: [{ uri: 'https://home.example', local: true }],
  },
]
async function mock(page: Page) {
  const requests: { host: string; path: string; token?: string }[] = []
  let polls = 0
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.href === start) return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
    const path = url.pathname
    const token = route.request().headers()['x-plex-token']
    requests.push({ host: url.host, path: path + url.search, token })
    function json(data: unknown) {
      return route.fulfill({ json: data })
    }
    if (path === '/api/v2/pins') return json({ id: 456, code: 'opaque-code', expiresIn: 120 })
    if (path === '/api/v2/pins/456') return json({ authToken: ++polls === 1 ? null : account })
    if (path === '/api/v2/resources') return json(devices)
    if (path === '/identity') {
      if (url.origin === host)
        return route.fulfill({
          contentType: 'application/xml',
          body: '<MediaContainer machineIdentifier="shared-id"/>',
        })
      return json({
        MediaContainer: { machineIdentifier: url.host === 'home.example' ? 'my-id' : 'mismatch' },
      })
    }
    if (path === '/library/sections')
      return json({
        MediaContainer: {
          Directory: [
            { type: 'movie', key: '1', title: 'Film shelf' },
            { type: 'show', key: '2', title: 'Box sets' },
            { type: 'artist', key: '3', title: 'Music' },
            { type: 'movie', key: '4', title: 'Empty' },
          ],
        },
      })
    if (path === '/library/sections/4/all') return json({ MediaContainer: { size: 0 } })
    if (path === '/library/sections/2/all')
      return json({
        MediaContainer: { Metadata: [{ ratingKey: '7', title: 'Weekend TV', childCount: 3 }] },
      })
    if (path === '/library/sections/1/all') {
      const offset = Number(url.searchParams.get('X-Plex-Container-Start'))
      const rows = Array.from({ length: offset ? 1 : 200 }, (_, i) => ({
        title: 'Feature ' + (i + offset + 1),
        ratingKey: String(1 + i + offset),
        duration: 6000000,
        summary: 'Test summary',
        thumb: i === 0 ? '/library/metadata/1/thumb/15' : 'https://foreign.example/path',
        Genre: [{ tag: 'Mystery' }],
      }))
      return json({ MediaContainer: { totalSize: 201, offset, Metadata: rows } })
    }
    if (path === '/photo/:/transcode')
      return route.fulfill({ path: 'src/assets/covers-1.webp', contentType: 'image/webp' })
    return route.abort()
  })
  await page.goto(start)
  await page.locator('#plex').click()
  return requests
}
test('Plex approval, server fallback, full search, page changes and sign out', async ({ page }) => {
  test.setTimeout(90000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const requests = await mock(page)
  await expect(page.locator('#authorize')).toBeVisible()
  const link = new URL((await page.locator('#authorize').getAttribute('href'))!)
  expect(link.origin + link.pathname).toBe('https://app.plex.tv/auth')
  const params = new URLSearchParams(link.hash.slice(2))
  expect(params.get('code')).toBe('opaque-code')
  expect(params.get('clientID')).toBeTruthy()
  await expect(page.locator('#options button').first()).toContainText('Home', { timeout: 10000 })
  await expect(page.locator('#options')).not.toContainText('Player')
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#options')).not.toContainText('Music')
  await page.getByText('Empty', { exact: true }).click()
  await expect(page.locator('#accountStatus')).toContainText('empty')
  await page.getByText('Back', { exact: true }).click()
  await page.getByText('Film shelf', { exact: true }).click()
  await expect(page.locator('#aisles')).toContainText('Aisle 1 / 5')
  await page.locator('#aisleNext').click()
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Feature 51')
  await expect(page.locator('#watch')).toHaveAttribute(
    'href',
    'https://app.plex.tv/desktop/#!/server/shared-id/details?key=%2Flibrary%2Fmetadata%2F51',
  )
  await page.locator('#save').click()
  await page.locator('#return').click()
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Feature 201')
  await expect(page.locator('#results button')).toHaveCount(1)
  await page.locator('#results button').click()
  await expect(page.locator('#inspect h1')).toHaveText('Feature 201')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.locator('#plex').click()
  await page.locator('#options').getByText('Home', { exact: true }).click()
  await page.getByText('Box sets', { exact: true }).click()
  await expect(page.locator('#aisles')).toBeHidden()
  await expect(page.locator('#count')).toBeEmpty()
  await page.mouse.click(448, 410)
  await expect(page.locator('#inspect h1')).toHaveText('Weekend TV')
  await expect(page.locator('.meta')).toContainText('3 seasons')
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details/)
  await page.locator('#return').click()
  await page.locator('#plex').click()
  await page.locator('#signOut').click()
  await expect(page.locator('#plex')).toHaveText('Sign in with Plex')
  expect(requests.some((r) => r.path.includes('Container-Start=200'))).toBe(true)
  expect(requests.some((r) => r.path.startsWith('/photo/:/transcode'))).toBe(true)
  for (const r of requests) {
    expect(r.path).not.toMatch(/test-account|test-shared|X-Plex-Token/i)
    expect(r.host).not.toMatch(/foreign|insecure/)
    if (r.host === 'wrong.example' || r.path === '/identity') expect(r.token).toBeUndefined()
    if (r.path.startsWith('/api/v2/resources')) expect(r.token).toBe(account)
    if (r.path.startsWith('/library/') || r.path.startsWith('/photo/'))
      expect(r.token).toBe(r.host === 'home.example' ? 'test-home' : serverKey)
  }
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(
    /test-account|test-shared|opaque-code/,
  )
  expect(errors).toEqual([])
})
test('expired authorization can be retried or cancelled', async ({ page }) => {
  await mock(page)
  await page.route('**/pins/456', (route) => route.fulfill({ status: 404 }))
  await expect(page.locator('#accountStatus')).toContainText('expired', { timeout: 10000 })
  await page.getByText('Try again').click()
  await expect(page.locator('#authorize')).toBeVisible()
  await page.getByLabel('Close Plex').click()
  await expect(page.locator('#account')).not.toBeVisible()
})

const episodeRows = [
  { ratingKey: '701', parentIndex: 0, index: 1, title: 'Outside the studio' },
  { ratingKey: '702', parentIndex: 1, index: 1, title: 'Pilot', viewCount: 1 },
  {
    ratingKey: '703',
    parentIndex: 1,
    index: 2,
    title: 'The last broadcast',
    duration: 2550000,
    viewOffset: 745000,
    summary:
      'When an old radio picks up a signal from the future, Jo has one night to track down the caller.',
  },
  { ratingKey: '704', parentIndex: 2, index: 1, title: 'Back on the air' },
]
async function openSeries(page: Page, server = 'Shared cinema') {
  await page.locator('#options').getByText(server, { exact: true }).click({ timeout: 15000 })
  await page.getByText('Box sets', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden()
  await page.locator('#search').click()
  await page.locator('#results button').first().click()
}
test('select an exact episode across pages, follow the web link and preserve the open tape', async ({
  page,
}) => {
  await mock(page)
  await page
    .context()
    .route('https://app.plex.tv/**', (route) => route.fulfill({ body: 'Plex Web test destination' }))
  await page.route('**/7/allLeaves?*', (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get('X-Plex-Container-Start'))
    return route.fulfill({
      json: { MediaContainer: { totalSize: 4, Metadata: episodeRows.slice(start, start + 2) } },
    })
  })
  await openSeries(page)
  await expect(page.locator('#season')).toHaveValue('1')
  await expect(page.locator('#episode')).toHaveValue('703')
  await expect(page.locator('#progress')).toContainText('12:25 of 42:30')
  await expect(page.locator('#seriesProgress')).toHaveText('1 / 4 watched')
  await expect(page.locator('#native')).toBeHidden()
  await page.locator('#season').selectOption('0')
  await expect(page.locator('#episodeDetails')).toContainText('Outside the studio')
  await page.locator('#upNext').click()
  await expect(page.locator('#episode')).toHaveValue('703')
  await page.locator('#season').selectOption('2')
  const [target] = await Promise.all([page.waitForEvent('popup'), page.locator('#watch').click()])
  expect(target.url()).toBe(
    'https://app.plex.tv/desktop/#!/server/shared-id/details?key=%2Flibrary%2Fmetadata%2F704',
  )
  await target.close()
  await expect(page.locator('#episode')).toHaveValue('704')
  await page.locator('#return').click()
  await page.locator('#results button').first().click()
  await expect(page.locator('#episode')).toHaveValue('704')
})
test('a denied episode request leaves the series link intact and offers retry', async ({ page }) => {
  await mock(page)
  await page.route('**/7/allLeaves?*', (r) => r.fulfill({ status: 403 }), { times: 1 })
  await openSeries(page, 'Home')
  await expect(page.locator('#retryEpisodes')).toBeVisible()
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details.*%2F7$/)
  await page.route('**/7/allLeaves?*', (r) =>
    r.fulfill({ json: { MediaContainer: { Metadata: episodeRows.slice(0, 2) } } }),
  )
  await page.locator('#retryEpisodes').click()
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details.*%2F702$/)
  await expect(page.locator('#progress')).toContainText('Watched')
})
