import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test, expect } from '@playwright/test'
import { openCatalog } from './catalog'
import { localHost } from '../src/plex'
import { timestamp } from '../src/viewing'
import { devices, mock, start } from './plex-mock'

test('localHost classifies CGNAT, IPv4-mapped IPv6, multicast, and intranet hosts as local', () => {
  const hex = 'a'.repeat(32)
  for (const host of [
    'localhost',
    'plex.local',
    'nas',
    'plex.lan',
    'media.internal',
    'box.home.arpa',
    '100.64.0.1',
    `100-64-0-1.${hex}.plex.direct`,
    '::1',
    '::',
    '0:0:0:0:0:0:0:1',
    '[::ffff:127.0.0.1]',
    '[::ffff:192.168.1.5]',
    `--ffff-7f00-1.${hex}.plex.direct`,
    `--ffff-c0a8-105.${hex}.plex.direct`,
    '224.0.0.1',
    '198.18.0.1',
    '169.254.169.254',
    'fd12:3456:789a::1',
  ]) {
    expect(localHost(host), host).toBe(true)
  }
  for (const host of [
    'remote.example',
    '8.8.8.8',
    `8-8-8-8.${hex}.plex.direct`,
    '2606:4700:4700::1111',
  ]) {
    expect(localHost(host), host).toBe(false)
  }
})

test('timestamp clamps negative and non-finite inputs safely', () => {
  expect(timestamp(-5000)).toBe('0:00')
  expect(timestamp(Number.NaN)).toBe('0:00')
  expect(timestamp(Number.POSITIVE_INFINITY)).toBe('0:00')
  expect(timestamp(3723000)).toBe('1:02:03')
})

test('built CSP header enforces without console errors or violations', async ({ page }) => {
  const headersFile = readFileSync(resolve('dist/_headers'), 'utf8')
  const match = /Content-Security-Policy:\s*(.+)/.exec(headersFile)
  expect(match?.[1]).toBeTruthy()
  const csp = match![1].trim()
  expect(csp).not.toContain('unsafe-inline')
  expect(csp).toContain("frame-ancestors 'none'")

  const violations: string[] = []
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Content Security Policy/i.test(msg.text()))
      violations.push(msg.text())
  })
  await page.route(start, (route) =>
    route.fulfill({
      path: 'dist/index.html',
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': csp },
    }),
  )
  await page.goto(start)
  await expect(page.locator('#previewSignIn')).toBeVisible()
  if (await page.locator('#previewBrowse').isVisible()) {
    await openCatalog(page)
    await page.locator('#results button').first().click()
  } else {
    await page.mouse.click(665, 415)
  }
  await expect(page.locator('#inspect')).toBeVisible()
  await page.getByText('Flip case').click()
  await expect(page.locator('#case')).toHaveClass('flipped')
  expect(violations).toEqual([])
  expect(errors).toEqual([])
})

test('inspect shortcuts ignore modifier keys and single-item navigation stays intact', async ({
  page,
}) => {
  await mock(page, undefined, true)
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: { MediaContainer: { Metadata: [{ ratingKey: '10', title: 'Deep Signal' }] } },
    }),
  )
  await page.locator('#authorize').click()
  await page.getByText('Shared cinema', { exact: true }).click()
  await expect(page.locator('#account')).toBeHidden()
  await page.keyboard.press('/')
  await page.getByRole('searchbox').fill('Deep Signal')
  await expect(page.locator('#results button')).toHaveCount(1)
  await page.locator('#results button').click()
  await expect(page.locator('#inspect h1')).toHaveText('Deep Signal')
  await page.keyboard.press('Control+f')
  await expect(page.locator('#case')).not.toHaveClass('flipped')
  await page.keyboard.press('f')
  await expect(page.locator('#case')).toHaveClass('flipped')
  // Arrow keys with 1 item in order must not re-open and reset flipped state.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#case')).toHaveClass('flipped')
})

test('refreshing libraries re-fetches sections and malformed episode indices stay safe', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await mock(page, [{ ...devices[0], name: '' }], true)
  let includeAddedSection = false
  await page.route('**/library/sections', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          Directory: [
            { type: 'movie', key: '1', title: 'Film shelf' },
            ...(includeAddedSection ? [{ type: 'show', key: '2', title: 'New TV' }] : []),
          ],
        },
      },
    }),
  )
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: { MediaContainer: { Metadata: [{ ratingKey: '10', title: 'Only Film' }] } },
    }),
  )
  await page.route('**/7/allLeaves?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          Metadata: [
            { ratingKey: '701', parentIndex: '', index: 'bad', title: 'Pilot' },
            { ratingKey: '702', parentIndex: 'NaN', index: '', title: 'Episode Two' },
          ],
        },
      },
    }),
  )
  await page.locator('#authorize').click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  // Empty server name must not overwrite demo favorites in localStorage.
  await page.locator('#search').click()
  await page.locator('#results button').first().click()
  await page.locator('#save').click()
  expect(await page.evaluate(() => localStorage.getItem('aisle95:list'))).toBeNull()
  await page.locator('#return').click()

  // Add a new library on the server and refresh without re-selecting the server.
  includeAddedSection = true
  await page.locator('#refresh').click()
  await expect(page.locator('#catalogStatus')).toHaveText('2 titles', { timeout: 15000 })
  await page.getByRole('searchbox').fill('Weekend TV')
  await page.locator('#results button').first().click()
  // Empty/NaN parentIndex must fall back to Season 1 (not Specials/NaN crash).
  await expect(page.locator('#season')).toHaveValue('1')
  await expect(page.locator('#episode')).toHaveValue('701')
  expect(errors).toEqual([])
})

test('clients response with empty Server array still discovers Player entries and parameterized poster MIME', async ({
  page,
}) => {
  await mock(page, [{ ...devices[0] }, { ...devices[1], owned: true, clientIdentifier: 'den' }], true)
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          Metadata: [{ ratingKey: '10', title: 'Only Film', thumb: '/library/metadata/10/thumb/1' }],
        },
      },
    }),
  )
  await page.route('**/photo/:/transcode?*', (route) =>
    route.fulfill({
      path: 'src/assets/covers-1.webp',
      contentType: 'image/webp; charset=binary',
    }),
  )
  await page.route('**/clients', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          Server: [],
          Player: [
            {
              name: 'Living Room',
              machineIdentifier: 'den',
              protocol: 'plex',
              protocolCapabilities: 'playback,timeline,playqueues',
            },
          ],
        },
      },
    }),
  )
  await page.locator('#authorize').click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await page.locator('#search').click()
  await page.locator('#results button').first().click()
  await page.locator('#findPlayer').click()
  await expect(page.locator('#player option')).toHaveText(['Choose a player', 'Living Room'])
})
