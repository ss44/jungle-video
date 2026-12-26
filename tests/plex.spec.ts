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

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === 'https://app.plex.tv' && url.pathname === '/auth')
      return route.fulfill({
        contentType: 'text/html',
        body: `<script>location.replace(new URLSearchParams(location.hash.slice(2)).get('forwardUrl'))</script>`,
      })
    if (url.origin === new URL(start).origin && url.pathname === '/')
      return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
    const path = url.pathname
    const token = route.request().headers()['x-plex-token']
    requests.push({ host: url.host, path: path + url.search, token })
    function json(data: unknown) {
      return route.fulfill({ json: data })
    }
    if (path === '/api/v2/pins') return json({ id: 456, code: 'opaque-code', expiresIn: 120 })
    if (path === '/api/v2/pins/456') return json({ authToken: account })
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
  expect(params.get('forwardUrl')).toBe(start + '#plex-return')
  await page.locator('#authorize').click()
  await expect(page.locator('#options button').first()).toContainText('Home', { timeout: 10000 })
  await expect(page).toHaveURL(start)
  expect(page.context().pages()).toHaveLength(1)
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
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
  await expect(page.locator('#accountStatus')).toContainText('permission')
  expect(requests.some((r) => r.host === 'home.example')).toBe(false)
  await page.getByText('Try local network').click()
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
    expect(r.host).not.toMatch(/foreign|insecure|wrong/)
    if (r.path === '/identity') expect(r.token).toBeUndefined()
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
  await page.locator('#authorize').click()
  await expect(page.locator('#accountStatus')).toContainText('expired', { timeout: 10000 })
  await page.getByText('Try again').click()
  await expect(page.locator('#authorize')).toBeVisible()
  await page.getByLabel('Close Plex').click()
  await expect(page.locator('#account')).not.toBeVisible()
})

test('a verified relay works without contacting local or mislabelled private addresses', async ({
  page,
}) => {
  const requests = await mock(page)
  await page.route('**/api/v2/resources?*', (route) =>
    route.fulfill({
      json: [
        {
          ...devices[0],
          connections: [
            { uri: 'https://home.example', local: true },
            { uri: 'https://192-168-1-22.server.plex.direct:32400', local: false },
            { uri: 'https://custom.example', address: 'fd00::1', local: false },
            { uri: 'https://wrong.example', local: false },
            { uri: host, local: false, relay: true },
          ],
        },
      ],
    }),
  )
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.getByText('Film shelf')).toBeVisible()
  expect(requests.filter((r) => !r.path.startsWith('/api/'))).toEqual([
    { host: 'wrong.example', path: '/identity', token: undefined },
    { host: 'remote.example', path: '/identity', token: undefined },
    { host: 'remote.example', path: '/library/sections', token: serverKey },
  ])
})

test('remote errors survive fallback and local permission can be declined', async ({ page }) => {
  const requests = await mock(page)
  await page.route('**/library/sections', (route) => route.fulfill({ status: 403 }))
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#accountStatus')).toContainText('Plex denied access')
  await page.getByText('Retry remote connection').click()
  await expect(page.locator('#accountStatus')).toContainText('permission')
  expect(requests.some((r) => r.host === 'wrong.example')).toBe(false)
  await page.getByText('Back', { exact: true }).click()
  await page.getByText('Home', { exact: true }).click()
  await page.route('https://home.example/identity', (route) => route.abort('accessdenied'))
  await page.getByText('Try local network').click()
  await expect(page.locator('#accountStatus')).toContainText('locally')
  await page.getByText('Back', { exact: true }).click()
  await expect(page.getByText('Shared cinema', { exact: true })).toBeVisible()
})

test('cancelling clears pending approval and a stale return cannot check a PIN', async ({ page }) => {
  const requests = await mock(page)
  await expect(page.locator('#authorize')).toBeVisible()
  await page.getByLabel('Close Plex').click()
  await expect.poll(() => page.evaluate(() => sessionStorage.length)).toBe(0)
  await page.goto(start + '?id=456#plex-return')
  await expect(page.locator('#accountStatus')).toContainText('expired')
  expect(requests.some((r) => r.path.endsWith('/456'))).toBe(false)
})
