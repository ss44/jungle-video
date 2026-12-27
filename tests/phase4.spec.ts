import { test, expect } from '@playwright/test'
import { matchPopularInLibrary, normalizeGuid, normalizeTitle } from '../src/discovery'
import type { PlexMovie } from '../src/plex'
import { devices, mock, start } from './plex-mock'

const sampleFeed = {
  updatedAt: '2026-12-25T00:00:00Z',
  source: 'Test Discovery Feed',
  trending: [
    {
      stableId: 'imdb://tt15239678',
      mediaType: 'movie',
      title: 'Dune: Part Two',
      year: '2024',
      genre: 'Sci-Fi / Adventure',
      rating: 'PG-13',
      runtime: '166 min',
      network: 'Max',
      posterUrl: 'https://store.example/posters/dune2.webp',
      summary: 'Desert saga continues.',
      guids: ['imdb://tt15239678', 'tmdb://693134'],
      rank: 1,
    },
    {
      stableId: 'imdb://tt11280740',
      mediaType: 'show',
      title: 'Severance',
      year: '2022',
      genre: 'Sci-Fi / Thriller',
      rating: 'TV-MA',
      runtime: '2 seasons',
      network: 'Apple TV+',
      summary: 'Work and life memories split.',
      guids: ['imdb://tt11280740', 'tmdb://95396', 'tvdb://371980'],
      rank: 2,
    },
  ],
  comingSoon: [
    {
      stableId: 'imdb://tt26743210',
      mediaType: 'movie',
      title: 'Project Hail Mary',
      year: '2026',
      genre: 'Sci-Fi',
      rating: 'PG-13',
      runtime: 'Coming Soon',
      network: 'Theatrical',
      releaseWindow: 'Coming Soon · Spring',
      summary: 'Solo astronaut mission.',
      guids: ['imdb://tt26743210'],
    },
  ],
  popularMovies: [
    {
      rank: 1,
      title: 'Dune: Part Two',
      year: '2024',
      mediaType: 'movie',
      guids: ['imdb://tt15239678', 'tmdb://693134'],
    },
    { rank: 2, title: 'Legacy Classic', year: '1995', mediaType: 'movie', guids: ['imdb://tt0113277'] },
    { rank: 3, title: 'Title Only Match', year: '1999', mediaType: 'movie', guids: ['tmdb://999999'] },
  ],
  popularShows: [
    { rank: 1, title: 'Severance', year: '2022', mediaType: 'show', guids: ['tvdb://371980'] },
  ],
}

test('normalizeGuid and matchPopularInLibrary handle modern, legacy GUIDs, title+year fallback, and rating backfill', () => {
  expect(normalizeGuid('imdb://tt0133093')).toBe('imdb://tt0133093')
  expect(normalizeGuid('com.plexapp.agents.imdb://tt0113277?lang=en')).toBe('imdb://tt0113277')
  expect(normalizeGuid('com.plexapp.agents.themoviedb://603?lang=en')).toBe('tmdb://603')
  expect(normalizeGuid('com.plexapp.agents.thetvdb://371980?lang=en')).toBe('tvdb://371980')
  expect(normalizeTitle('The Matrix: Reloaded!')).toBe('matrix reloaded')

  const items: PlexMovie[] = [
    {
      id: 0,
      key: '10',
      type: 'movie',
      title: 'Title Only Match',
      year: '1999',
      genre: 'Drama',
      rating: 'R',
      runtime: '120 min',
      summary: '',
      url: '',
      duration: 7200000,
      offset: 0,
      watched: false,
    },
    {
      id: 1,
      key: '11',
      type: 'movie',
      title: 'Different Title',
      year: '2024',
      genre: 'Sci-Fi',
      rating: 'PG-13',
      runtime: '166 min',
      summary: '',
      url: '',
      duration: 9960000,
      offset: 0,
      watched: false,
      guids: ['tmdb://693134'],
    },
    {
      id: 2,
      key: '12',
      type: 'movie',
      title: 'Heat',
      year: '1995',
      genre: 'Crime',
      rating: 'R',
      runtime: '170 min',
      summary: '',
      url: '',
      duration: 10200000,
      offset: 0,
      watched: false,
      guids: ['imdb://tt0113277'],
    },
    {
      id: 3,
      key: '13',
      type: 'movie',
      title: 'Niche Gem',
      year: '1991',
      genre: 'Indie',
      rating: 'PG',
      runtime: '95 min',
      summary: '',
      url: '',
      duration: 5700000,
      offset: 0,
      watched: false,
      ratingScore: 8.9,
    },
  ]

  const result = matchPopularInLibrary(items, [0, 1, 2, 3], {
    ...sampleFeed,
    trending: [],
    comingSoon: [],
  })
  expect(result.guidMatches).toBe(2)
  expect(result.titleMatches).toBe(1)
  expect(result.fallbackUsed).toBe(true)
  expect(result.matches.map((m) => m.id)).toEqual([1, 2, 0, 3])
  expect(result.matches.map((m) => m.matchedBy)).toEqual([
    'guid',
    'guid',
    'title-year',
    'rating-fallback',
  ])
})

test('guest preview labels featured movies and TV and falls back to fictional movies if artwork fails', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null
      return original.call(this, type, ...args)
    }
  })
  const posterUrl = 'https://image.tmdb.org/t/p/w342/dune.jpg'
  const untrustedPosterUrl = 'https://foreign.example/poster.jpg'
  let posterWorks = true
  let posterRequests = 0
  let untrustedRequests = 0
  await page.route(start, (route) =>
    route.fulfill({ path: 'dist/index.html', contentType: 'text/html' }),
  )
  await page.route('**/discovery.json', (route) =>
    route.fulfill({
      json: {
        ...sampleFeed,
        trending: sampleFeed.trending.map((item) => ({ ...item, posterUrl })),
        comingSoon: sampleFeed.comingSoon.map((item) => ({
          ...item,
          posterUrl: posterWorks ? posterUrl : untrustedPosterUrl,
        })),
      },
    }),
  )
  await page.route(posterUrl, (route) => {
    expect(route.request().headers()['x-plex-token']).toBeUndefined()
    posterRequests++
    return posterWorks
      ? route.fulfill({
          path: 'src/assets/covers-1.webp',
          contentType: 'image/webp',
          headers: { 'Access-Control-Allow-Origin': '*' },
        })
      : route.fulfill({ status: 404 })
  })
  await page.route(untrustedPosterUrl, (route) => {
    untrustedRequests++
    return route.abort()
  })

  await page.goto(start)
  await expect(page.locator('#posterCredit')).toBeVisible()
  await page.getByRole('button', { name: 'Browse the preview' }).click()
  await expect(page.getByRole('dialog', { name: 'Featured Movies & TV' })).toBeVisible()
  await expect(page.locator('#results button')).toHaveCount(3)
  await expect(page.getByRole('button', { name: /Severance/ })).toBeVisible()
  expect(posterRequests).toBeGreaterThan(0)
  await page.getByRole('button', { name: /Project Hail Mary/ }).click()
  const details = page.getByRole('dialog', { name: 'Title details' })
  await expect(details.getByRole('heading')).toHaveText('Project Hail Mary')
  await page.getByText('Flip case').click()
  await expect(page.locator('.synopsis')).toHaveText('Solo astronaut mission.')
  await expect(page.locator('#save')).toBeHidden()
  await expect(page.locator('#tapeSignIn')).toBeVisible()

  posterWorks = false
  await page.reload()
  await expect(page.locator('#previewSignIn')).toBeVisible()
  await expect(page.locator('#posterCredit')).toBeHidden()
  await page.getByRole('button', { name: 'Browse the preview' }).click()
  await expect(page.getByRole('dialog', { name: 'Preview movies' })).toBeVisible()
  await expect(page.locator('#results button')).toHaveCount(12)
  await expect(page.locator('#results')).toContainText('Hard Stop')
  await expect(page.locator('#results')).not.toContainText('Project Hail Mary')
  expect(untrustedRequests).toBe(0)
})

test('Most Popular tab, discovery tabs, filters, sorting, custom sign, and per-library settings work on Plex libraries', async ({
  page,
}) => {
  const requests = await mock(page)
  await page.route('https://store.example/discovery.json', (route) =>
    route.fulfill({ json: sampleFeed }),
  )
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          totalSize: 4,
          Metadata: [
            {
              ratingKey: '101',
              title: 'Alpha Movie',
              year: 2024,
              Genre: [{ tag: 'Sci-Fi' }],
              Guid: [{ id: 'tmdb://693134' }],
              Collection: [{ tag: 'Favorites Collection' }],
              addedAt: 1700000100,
              audienceRating: 8.8,
              viewCount: 0,
              duration: 7200000,
            },
            {
              ratingKey: '102',
              title: 'Beta In Progress',
              year: 1995,
              Genre: [{ tag: 'Action' }],
              guid: 'com.plexapp.agents.imdb://tt0113277?lang=en',
              addedAt: 1700000300,
              lastViewedAt: 1700005000,
              viewOffset: 1200000,
              duration: 6000000,
              audienceRating: 8.3,
            },
            {
              ratingKey: '103',
              title: 'Title Only Match',
              year: 1999,
              Genre: [{ tag: 'Drama' }],
              addedAt: 1700000200,
              viewCount: 1,
              duration: 5400000,
              audienceRating: 7.5,
            },
            {
              ratingKey: '104',
              title: 'Unmatched Comedy',
              year: 2020,
              Genre: [{ tag: 'Comedy' }],
              addedAt: 1700000400,
              viewCount: 0,
              duration: 5400000,
              audienceRating: 9.1,
            },
          ],
        },
      },
    }),
  )
  await page.route('**/library/sections/2/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          totalSize: 1,
          Metadata: [
            {
              ratingKey: '201',
              title: 'Severance',
              year: 2022,
              childCount: 2,
              Genre: [{ tag: 'Sci-Fi' }],
              Guid: [{ id: 'tvdb://371980' }],
              addedAt: 1700000500,
              audienceRating: 8.7,
            },
          ],
        },
      },
    }),
  )

  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#catalogStatus')).toHaveText('5 titles')

  // Verify includeGuids=1 was sent to Plex.
  expect(requests.some((r) => r.path.includes('includeGuids=1'))).toBe(true)

  await page.locator('#search').click()

  // Most Popular tab matches GUIDs (modern + legacy + TVDB), title+year, and backfills rated titles.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'Most Popular' }).click()
  await expect(page.locator('#discoveryBanner')).toContainText('Matched 4 popular titles')
  const popularTitles = await page.locator('#results button').allTextContents()
  expect(popularTitles[0]).toContain('#1')
  expect(popularTitles[1]).toContain('#1')
  expect(popularTitles.some((t) => t.includes('Beta In Progress') && t.includes('#2'))).toBe(true)
  expect(popularTitles.some((t) => t.includes('Title Only Match') && t.includes('#3'))).toBe(true)

  // Continue Watching tab shows only in-progress items.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'Continue Watching' }).click()
  await expect(page.locator('#results button')).toHaveCount(1)
  await expect(page.locator('#results button').first()).toContainText('Beta In Progress')

  // Collections tab shows Plex collections.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'Collections' }).click()
  await expect(page.locator('#results button')).toHaveCount(1)
  await expect(page.locator('#results button').first()).toContainText('Alpha Movie')

  // Staff Picks tab recommends unwatched titles.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'Staff Picks' }).click()
  await expect(page.locator('#results button')).not.toHaveCount(0)

  // Filter by Watched status on All tab.
  await page.locator('#libraryTabs').getByRole('tab', { name: 'All' }).click()
  await page.locator('#filterWatched').selectOption('watched')
  await expect(page.locator('#results button')).toHaveCount(1)
  await expect(page.locator('#results button').first()).toContainText('Title Only Match')
  await page.locator('#filterWatched').selectOption('all')

  // Close library, open Account settings to test custom server branding & per-library toggle.
  await page.locator('#library .close').click()
  await page.locator('#plex').click()
  await expect(page.locator('#serverSettings')).toBeVisible()
  await page.locator('#customSign').fill('Friday Night Video')
  // Disable TV section ("Box sets").
  await page.locator('#libraryToggles input[value="2"]').uncheck()
  await page.locator('#saveBranding').click()
  await expect(page.locator('#accountStatus')).toContainText('Saved server sign')
  await page.locator('#account .close').click()

  // Verify disabled TV section is hidden from Search.
  await page.locator('#search').click()
  await expect(page.locator('#results button')).toHaveCount(4)
  await expect(page.locator('#results')).not.toContainText('Severance')
})

test('Plex Home profile switch with PIN isolates data and expired/revoked sessions recover cleanly', async ({
  page,
}) => {
  let currentToken = 'test-account'
  await mock(page)
  await page.route('https://plex.tv/api/v2/user', (route) => {
    const token = route.request().headers()['x-plex-token']
    if (token === 'kids-token') {
      return route.fulfill({
        json: { id: 2, uuid: 'kids-uuid', title: 'Kids Profile', restricted: true, admin: false },
      })
    }
    return route.fulfill({
      json: { id: 1, uuid: 'admin-uuid', title: 'Admin User', restricted: false, admin: true },
    })
  })
  await page.route('https://plex.tv/api/v2/home/users', (route) =>
    route.fulfill({
      json: {
        users: [
          {
            id: 1,
            uuid: 'admin-uuid',
            title: 'Admin User',
            admin: true,
            restricted: false,
            protected: false,
          },
          {
            id: 2,
            uuid: 'kids-uuid',
            title: 'Kids Profile',
            admin: false,
            restricted: true,
            protected: true,
          },
        ],
      },
    }),
  )
  await page.route('https://plex.tv/api/v2/home/users/kids-uuid/switch*', (route) => {
    const pin = new URL(route.request().url()).searchParams.get('pin')
    if (pin !== '1234') return route.fulfill({ status: 403, json: { error: 'Wrong PIN' } })
    currentToken = 'kids-token'
    return route.fulfill({
      json: {
        id: 2,
        uuid: 'kids-uuid',
        title: 'Kids Profile',
        restricted: true,
        admin: false,
        authToken: 'kids-token',
      },
    })
  })
  await page.route('**/api/v2/resources?*', (route) => {
    const token = route.request().headers()['x-plex-token']
    if (token === 'kids-token') {
      return route.fulfill({
        json: [
          {
            ...devices[0],
            name: 'Kids Server',
            clientIdentifier: 'kids-srv',
            accessToken: 'kids-srv-tok',
          },
        ],
      })
    }
    return route.fulfill({ json: devices })
  })
  await page.route('https://remote.example/identity', (route) =>
    route.fulfill({
      contentType: 'application/xml',
      body: `<MediaContainer machineIdentifier="${currentToken === 'kids-token' ? 'kids-srv' : 'shared-id'}"/>`,
    }),
  )

  // Sign in as Admin and save a favorite.
  await page.locator('#remember').check()
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await page.locator('#search').click()
  await page.locator('#results button').first().click()
  await page.locator('#save').click()
  await expect(page.locator('#count')).toHaveText('1')
  await page.locator('#return').click()
  await page.locator('#library .close').click()

  // Switch to PIN-protected Kids Profile: wrong PIN fails, right PIN succeeds and isolates lists/cache.
  await page.locator('#plex').click()
  await page.getByText('Switch Plex Home profile').click()
  await page.getByText('Kids Profile').click()
  await expect(page.locator('#pinForm')).toBeVisible()
  await page.locator('#pinInput').fill('9999')
  await page.locator('#pinSubmit').click()
  await expect(page.locator('#accountStatus')).toContainText('Incorrect PIN')
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.locator('#pinInput').fill('1234')
  await page.locator('#pinSubmit').click()

  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#plex span')).toContainText('Kids Server (Kids Profile)')
  // Admin's favorite and remembered session must not cross over to the restricted profile!
  await expect(page.locator('#count')).toBeEmpty()
  expect(await page.evaluate(() => localStorage.getItem('aisle95:plex:session'))).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem('aisle95:plex:catalog'))).toBeNull()

  // Test expired remembered session recovery on reload.
  await page.evaluate(() => {
    localStorage.setItem(
      'aisle95:plex:session',
      JSON.stringify({ token: 'old-token', expiresAt: Date.now() - 1000 }),
    )
  })
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#notice')).toContainText('expired')
  expect(await page.evaluate(() => localStorage.getItem('aisle95:plex:session'))).toBeNull()
})
