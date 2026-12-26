import type { Page } from '@playwright/test'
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
async function mock(page: Page, resources: unknown[] = devices, singleLibrary = false) {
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
    if (url.origin === new URL(start).origin && url.pathname === '/discovery.json')
      return route.abort()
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
          ].filter(
            (section) => !singleLibrary || section.key === (url.hostname === 'home.example' ? '2' : '1'),
          ),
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
        // Rating key 7 belongs to the TV show on this server.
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

export { account, devices, host, mock, serverKey, start }
