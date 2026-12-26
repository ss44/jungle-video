import { test, expect } from '@playwright/test'
import { devices, host, mock } from './plex-mock'

test('reliability: handles server outage, changing permissions, inaccessible artwork, and keeps diagnostics private', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  // Use relay fallback + private server name & title to verify zero private data leaks in diagnostics.
  const privateServerName = 'SecretHomeNAS-192-168-1-77'
  const privateTitle = 'Confidential Family Home Video 1995'

  await mock(page, [
    {
      ...devices[0],
      name: privateServerName,
      clientIdentifier: 'secret-machine-id-999',
      accessToken: 'secret-server-token-xyz',
      connections: [
        { uri: 'https://offline-direct.example', local: false },
        { uri: host, local: false, relay: true },
      ],
    },
  ])

  await page.route('https://offline-direct.example/**', (route) => route.abort('failed'))
  await page.route('**/identity', (route) =>
    route.fulfill({
      contentType: 'application/xml',
      body: '<MediaContainer machineIdentifier="secret-machine-id-999"/>',
    }),
  )

  let revokeSection2 = false
  await page.route('**/library/sections/1/all?*', (route) =>
    route.fulfill({
      json: {
        MediaContainer: {
          totalSize: 1,
          Metadata: [
            {
              ratingKey: '10',
              title: privateTitle,
              year: 1995,
              thumb: '/library/metadata/10/thumb/1',
            },
          ],
        },
      },
    }),
  )
  await page.route('**/library/sections/2/all?*', (route) => {
    if (revokeSection2) return route.fulfill({ status: 403 })
    return route.fulfill({
      json: { MediaContainer: { totalSize: 1, Metadata: [{ ratingKey: '20', title: 'Private Show' }] } },
    })
  })
  // Simulate inaccessible & invalid-MIME artwork.
  await page.route('**/photo/:/transcode?*', (route) => route.fulfill({ status: 500 }))
  await page.route('**/library/metadata/10/thumb/1', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<html>not an image</html>' }),
  )

  await page.locator('#authorize').click()
  await expect(page.locator('#account')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#catalogStatus')).toHaveText('2 titles')

  // Inspect tape so poster loader attempts inaccessible artwork and falls back cleanly.
  await page.locator('#search').click()
  await page.locator('#results button').first().click()
  await expect(page.locator('#inspect h1')).toHaveText(privateTitle)
  await page.locator('#return').click()

  // Simulate permissions changing mid-session (section 2 becomes 403 on refresh).
  revokeSection2 = true
  await page.locator('#refresh').click()
  await expect(page.locator('#notice')).toContainText('Box sets', { timeout: 15000 })
  await page.locator('#library .close').click()

  // Open Settings -> Diagnostics & Privacy, opt into performance telemetry, and inspect report.
  await page.locator('#openSettings').click()
  await expect(page.locator('#settingPerf')).not.toBeChecked()
  await page.locator('#copyDiag').click()
  const reportBeforeOptIn = JSON.parse((await page.locator('#diagReport').textContent()) || '{}')
  expect(reportBeforeOptIn.performance).toBe('disabled (opt-in)')

  // Enable opt-in local performance diagnostics and regenerate report.
  await page.locator('#settingPerf').check()
  await page.locator('#copyDiag').click()
  const reportText = (await page.locator('#diagReport').textContent()) || ''
  const report = JSON.parse(reportText)
  expect(report.performance).toMatchObject({ frameSamples: expect.any(Number) })

  const codes = report.events.map((e: { code: string }) => e.code)
  expect(codes).toContain('remote_failed')
  expect(codes).toContain('relay_fallback')
  expect(codes).toContain('artwork_fallback')
  expect(codes).toContain('partial_import')

  // Guarantee zero private data appears anywhere in the exported report.
  expect(reportText).not.toContain(privateServerName)
  expect(reportText).not.toContain(privateTitle)
  expect(reportText).not.toContain('secret-machine-id-999')
  expect(reportText).not.toContain('secret-server-token-xyz')
  expect(reportText).not.toContain('test-account')
  expect(reportText).not.toContain('offline-direct.example')
  expect(reportText).not.toContain('remote.example')

  // Clear diagnostics cleanly.
  await page.locator('#clearDiag').click()
  await expect(page.locator('#diagSummary')).toContainText('No connection or import issues recorded')
  expect(errors).toEqual([])
})

test('reliability: revoked remembered session clears storage and recovers cleanly on 401', async ({
  page,
}) => {
  await mock(page)
  await page.route('**/api/v2/resources?*', (route) => route.fulfill({ status: 401 }))
  await page.route('**/api/v2/user', (route) => route.fulfill({ status: 401 }))

  // Seed a remembered session in localStorage and reload.
  await page.evaluate(() => {
    localStorage.setItem(
      'aisle95:plex:session',
      JSON.stringify({ token: 'revoked-token', expiresAt: Date.now() + 60000 }),
    )
    localStorage.setItem('aisle95:plex:list:shared-id', JSON.stringify(['10']))
  })
  await page.reload()
  await expect(page.locator('#accountTitle')).toHaveText('Session expired or revoked', {
    timeout: 15000,
  })
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('aisle95:plex:'))),
  ).toEqual([])
  await page.locator('#account .close').click()
  await page.locator('#openSettings').click()
  await expect(page.locator('#diagSummary')).toContainText('auth_revoked')
})
