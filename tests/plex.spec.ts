import { devices as profiles, test, expect, type Page } from '@playwright/test'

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
async function mock(page: Page, resources: unknown[] = devices) {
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
    if (path === '/api/v2/resources') return json(resources)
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
        ratingKey: i + offset === 6 ? '207' : String(1 + i + offset),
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
  await page.locator('#loading[hidden], #store.no-webgl').waitFor({ state: 'attached' })
  if (await page.locator('#library').isVisible()) await page.locator('#library .close').click()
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
  await expect(page.locator('#account')).toBeHidden()
  expect(requests.some((r) => r.path.startsWith('/library/sections/2/all'))).toBe(true)
  expect(requests.some((r) => r.path.startsWith('/library/sections/4/all'))).toBe(true)
  expect(requests.some((r) => r.path.startsWith('/library/sections/3/all'))).toBe(false)
  await expect(page.locator('#aisles')).toContainText('Aisle 1 / 5')
  await page.locator('#aisleNext').click()
  await page.mouse.click(665, 415)
  await expect(page.locator('#inspect h1')).toHaveText('Feature 51')
  await expect(page.locator('#watch')).toHaveAttribute(
    'href',
    'https://app.plex.tv/desktop/#!/server/shared-id/details?key=%2Flibrary%2Fmetadata%2F51',
  )
  await page
    .context()
    .route('https://app.plex.tv/**', (route) => route.fulfill({ body: 'Plex Web test destination' }))
  const [target] = await Promise.all([page.waitForEvent('popup'), page.locator('#watch').click()])
  await target.close()
  await expect(page.locator('#plex span')).toHaveText('Shared cinema')
  await expect(page.locator('#aisles')).toContainText('Aisle 2 / 5')
  await expect(page.locator('#inspect h1')).toHaveText('Feature 51')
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
  await expect(page.locator('#account')).toBeHidden()
  await expect(page.locator('#aisles')).toBeVisible()
  await expect(page.locator('#count')).toBeEmpty()
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Weekend TV')
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText('Weekend TV')
  await expect(page.locator('.meta')).toContainText('3 seasons')
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details/)
  await page.locator('#return').click()
  await page.locator('#library .close').click()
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
  await expect(page.locator('#plex span')).toHaveText('Shared cinema')
  expect(requests.filter((r) => !r.path.startsWith('/api/')).slice(0, 3)).toEqual([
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
async function openSeries(page: Page, server = 'Shared cinema', local = false) {
  await page.locator('#authorize').click()
  if (server) await page.locator('#options').getByText(server, { exact: true }).click({ timeout: 15000 })
  if (local) await page.getByText('Try local network').click()
  await expect(page.locator('#plex span')).toHaveText(server || 'Home', { timeout: 15000 })
  await expect(page.locator('#account')).toBeHidden()
  if (!(await page.locator('#library').isVisible())) await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Weekend TV')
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
  await openSeries(page, 'Home', true)
  await expect(page.locator('#retryEpisodes')).toBeVisible()
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details.*%2F7$/)
  await page.route('**/7/allLeaves?*', (r) =>
    r.fulfill({ json: { MediaContainer: { Metadata: episodeRows.slice(0, 2) } } }),
  )
  await page.locator('#retryEpisodes').click()
  await expect(page.locator('#watch')).toHaveAttribute('href', /my-id\/details.*%2F702$/)
  await expect(page.locator('#progress')).toContainText('Watched')
})

test('only a responding, linked player can receive an explicit episode queue and resume offset', async ({
  page,
}) => {
  await mock(page, [...devices, { ...devices[1], owned: true, clientIdentifier: 'den' }])
  await page.route('**/7/allLeaves?*', (r) =>
    r.fulfill({ json: { MediaContainer: { Metadata: episodeRows } } }),
  )
  await page.route('**/clients', (r) =>
    r.fulfill({
      body: `<MediaContainer>
    <Server name="Den" machineIdentifier="den" protocol="plex" protocolCapabilities="playback,timeline,playqueues"/>
    <Server name="Unlinked" machineIdentifier="client" protocol="plex" protocolCapabilities="playback,timeline,playqueues"/>
    <Server name="No queues" machineIdentifier="my-id" protocolCapabilities="playback,timeline"/>
  </MediaContainer>`,
    }),
  )
  const commands: URL[] = []
  const queues: URL[] = []
  const targets: string[] = []
  let grants = 0
  let polls = 0
  await page.route('**/player/**', (r) => {
    const url = new URL(r.request().url())
    targets.push(r.request().headers()['x-plex-target-client-identifier'])
    if (url.pathname === '/player/timeline/poll') {
      if (++polls === 1) return r.fulfill({ status: 403 })
      return r.fulfill({ body: '<MediaContainer size="0"/>' })
    }
    commands.push(url)
    return r.fulfill({ body: '<Response code="200" status="OK"/>' })
  })
  await page.route('**/playQueues?*', (r) => {
    expect(r.request().method()).toBe('POST')
    expect(r.request().headers()['x-plex-token']).toBe(serverKey)
    queues.push(new URL(r.request().url()))
    return r.fulfill({ json: { MediaContainer: { playQueueID: 42 } } })
  })
  await page.route('**/security/token?*', (r) => {
    expect(r.request().method()).toBe('POST')
    return r.fulfill({
      json: { MediaContainer: { token: ++grants === 1 ? serverKey : 'transient-test' } },
    })
  })
  await openSeries(page)
  await page.locator('#findPlayer').click()
  const player = page.locator('#player')
  const status = page.locator('#remoteStatus')
  await expect(player.locator('option')).toHaveText(['Choose a player', 'Den'])
  await player.selectOption('den')
  await expect(status).toContainText('unavailable')
  await expect(page.locator('#playControls')).toBeHidden()
  async function connect() {
    await player.selectOption('')
    await player.selectOption('den')
    await expect(status).toContainText('48 hours')
    await expect(page.locator('#resume')).toBeVisible()
    await expect(page.locator('#resume')).toContainText('12:25')
  }
  await connect()
  expect(queues).toHaveLength(0)
  await page.locator('#resume').click()
  await expect(status).toContainText('could not authorize')
  expect(commands).toHaveLength(0)
  await expect(page.locator('#watch')).toBeVisible()
  await connect()
  await page.locator('#resume').click()
  await expect(status).toContainText('sent to Den')
  await connect()
  await page.locator('#playFromStart').click()
  await expect(status).toContainText('sent to Den')
  expect(queues).toHaveLength(3)
  for (const queue of queues) {
    expect(queue.searchParams.get('uri')).toBe(
      'server://shared-id/com.plexapp.plugins.library/library/metadata/703',
    )
  }
  expect(commands.map((c) => c.searchParams.get('offset'))).toEqual(['745000', '0'])
  for (const command of commands) {
    expect(command.origin + command.pathname).toBe(host + '/player/playback/playMedia')
    expect(command.searchParams.get('key')).toBe('/library/metadata/703')
    expect(command.searchParams.get('token')).toBe('transient-test')
    expect(command.searchParams.get('containerKey')).toBe('/playQueues/42?window=200&own=1')
    expect(command.href).not.toContain(serverKey)
  }
  expect(new Set(targets)).toEqual(new Set(['den']))
  await page.locator('#season').selectOption('0')
  await expect(player).toBeHidden()
  await expect(page.locator('#playControls')).toBeHidden()
})

test.describe('mobile handoff', () => {
  const profile = profiles[process.env.AISLE_WEBKIT === '1' ? 'iPhone 13' : 'Pixel 7']
  test.use({ userAgent: profile.userAgent, hasTouch: true, isMobile: true, viewport: profile.viewport })
  test('keep web and optional app links separate for movies and shows via relay', async ({
    page,
    browser,
  }) => {
    console.log('Mobile profile on', browser.browserType().name(), browser.version())
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type === 'webgl2') return null
        return original.call(this, type, ...args)
      }
    })
    const requests = await mock(page, [
      {
        ...devices[2],
        provides: 'server',
        connections: [
          { uri: 'https://home.example', local: false, relay: true },
          { uri: 'https://wrong.example', local: true },
          { uri: 'https://offline.example', local: false },
        ],
      },
    ])
    await page.route('**/7/allLeaves?*', (r) =>
      r.fulfill({ json: { MediaContainer: { Metadata: episodeRows } } }),
    )
    await openSeries(page, '')
    const web = page.locator('#watch')
    const app = page.locator('#native')
    await expect(web).toHaveAttribute('href', /my-id\/details.*%2F703$/)
    await expect(app).toHaveAttribute(
      'href',
      'plex://libraries/my-id/unmatched/tv/%2Flibrary%2Fmetadata%2F7',
    )
    await expect(app).toHaveText('Try series in Plex app')
    await expect(page.locator('#findPlayer')).toBeHidden()
    await expect(page.locator('#playControls')).toBeHidden()
    await expect(page.locator('#remoteStatus')).toContainText('No linked players')
    await page.locator('#season').selectOption('0')
    await expect(web).toHaveAttribute('href', /my-id\/details.*%2F701$/)
    await expect(app).toBeVisible()
    await expect(web).toBeVisible()
    await page.locator('#return').tap()
    await page.locator('#library .close').tap()
    await page.locator('#plex').tap()
    await page.route('**/sections/1/all?*', (r) =>
      r.fulfill({
        json: {
          MediaContainer: {
            Metadata: [{ ratingKey: '84', title: 'Midnight', duration: 7200000, viewOffset: 3723000 }],
          },
        },
      }),
    )
    await page.locator('#options').getByText('Home', { exact: true }).tap()
    await expect(page.locator('#account')).toBeHidden()
    await page.locator('#results button').first().tap()
    await expect(web).toHaveAttribute('href', /my-id\/details.*%2F84$/)
    await expect(app).toHaveAttribute(
      'href',
      'plex://libraries/my-id/unmatched/%2Flibrary%2Fmetadata%2F84',
    )
    await expect(page.locator('#progress')).toContainText('1:02:03 of 2:00:00')
    await expect(page.locator('#series')).toBeHidden()
    expect(requests.filter((r) => r.path === '/identity').map((r) => r.host)).toEqual([
      'offline.example',
      'home.example',
      'offline.example',
      'home.example',
    ])
    expect(
      requests.filter((r) => r.token === 'test-home').every((r) => r.host === 'home.example'),
    ).toBeTruthy()
  })
})
const direct = 'https://8-8-8-8.' + 'a'.repeat(32) + '.plex.direct:32400'

test('a blocked anonymous check can verify a public server without forwarding tokens', async ({
  page,
}) => {
  const requests = await mock(page, [{ ...devices[0], connections: [{ uri: direct, local: false }] }])
  await page.route(direct + '/identity', (route) => route.abort('failed'))
  let status = 409
  let attempts = 0
  await page.route('**/.netlify/functions/plex-identity', (route) => {
    const req = route.request()
    expect(req.method()).toBe('POST')
    expect(req.headers()['x-plex-token']).toBeUndefined()
    expect(req.postDataJSON()).toEqual({ origin: direct, machine: 'shared-id' })
    attempts++
    return route.fulfill({ status })
  })
  await page.locator('#authorize').click()
  await expect(page.locator('#accountStatus')).toContainText('identity')
  expect(requests.some((r) => r.token === serverKey)).toBe(false)
  status = 200
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => attempts).toBe(2)
  await expect(page.locator('#accountStatus')).toContainText('remotely')
  expect(requests.some((r) => r.token === serverKey)).toBe(false)
  status = 204
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('#plex span')).toHaveText('Shared cinema')
  expect(requests.filter((r) => r.token === serverKey).slice(0, 1)).toEqual([
    { host: new URL(direct).host, path: '/library/sections', token: serverKey },
  ])
})

test('local permission denial offers recovery and never sends a local route to the helper', async ({
  page,
}) => {
  const lan = direct.replace('8-8-8-8', '192-168-1-2')
  const requests = await mock(page, [{ ...devices[2], connections: [{ uri: lan, local: true }] }])
  await page.route(lan + '/identity', (route) => route.abort('accessdenied'))
  await page.locator('#authorize').click()
  await expect(page.getByText('Try local network')).toBeVisible({ timeout: 15000 })
  await page.evaluate(() => {
    Object.defineProperty(navigator.permissions, 'query', { value: async () => ({ state: 'denied' }) })
  })
  await page.getByText('Try local network').click()
  await expect(page.locator('#accountStatus')).toContainText('site settings')
  expect(requests.some((r) => r.path.includes('plex-identity'))).toBe(false)
  expect(requests.some((r) => r.token === 'test-home')).toBe(false)
})

test('remembered login restores the combined catalog and favorites, then sign out clears them', async ({
  page,
}) => {
  test.setTimeout(90000)
  const requests = await mock(page)
  await page.locator('#remember').check()
  await page.locator('#authorize').click()
  let finish!: () => void
  const release = new Promise<void>((resolve) => {
    finish = resolve
  })
  await page.route(
    '**/sections/2/all?*',
    async (r) => {
      await release
      await r.fallback()
    },
    { times: 1 },
  )
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#accountStatus')).toContainText('Library 2 of 3')
  await expect(page.locator('#accountProgress')).toBeVisible()
  finish()
  await expect(page.locator('#account')).toBeHidden()
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Weekend TV')
  await page.locator('#results button').first().click()
  await page.locator('#save').click()
  const stored = await page.evaluate(() => JSON.stringify(localStorage))
  expect(stored).toContain(account)
  expect(stored).not.toContain(serverKey)
  expect(stored).not.toContain('opaque-code')
  requests.length = 0
  await page.reload()
  await expect(page.locator('#plex span')).toHaveText('Shared cinema', { timeout: 15000 })
  await expect(page.locator('#count')).toHaveText('1')
  expect(requests.some((r) => r.path.startsWith('/api/v2/pins') || r.path.includes('/all?'))).toBe(false)
  expect(requests.some((r) => r.path === '/library/sections' && r.token === serverKey)).toBe(true)
  await page.locator('#list').click()
  await expect(page.locator('#results button')).toHaveText('Weekend TV')
  await page.locator('#library .close').click()
  await page.locator('#plex').click()
  await page.locator('#signOut').click()
  await expect(page.locator('#plex')).toHaveText('Sign in with Plex')
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('aisle95:plex:'))),
  ).toEqual([])
})

test('a failed library leaves other titles browsable and can be refreshed', async ({ page }) => {
  await mock(page)
  await page.route('**/sections/2/all?*', (route) => route.fulfill({ status: 403 }), { times: 1 })
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#notice')).toContainText('Box sets')
  await expect(page.locator('#aisles')).toContainText('Aisle 1 / 5')
  expect(await page.evaluate(() => localStorage.getItem('aisle95:plex:session'))).toBeNull()
  await page.locator('#plex').click()
  await page.locator('#options').getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#notice')).toBeHidden()
  await page.locator('#search').click()
  await page.getByRole('searchbox').fill('Weekend TV')
  await expect(page.locator('#results button')).toHaveText('Weekend TV')
})
