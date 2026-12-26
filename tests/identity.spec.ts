import { expect, test } from '@playwright/test'
import verify, { publicAddress } from '../netlify/functions/plex-identity.mjs'

const endpoint = 'https://store.example/.netlify/functions/plex-identity'
const address = 'https://8-8-8-8.' + 'a'.repeat(32) + '.plex.direct:32400'

test('the identity helper rejects private addresses and non-Plex targets before any lookup', async () => {
  expect(publicAddress(address)).toBe('8.8.8.8')
  for (const origin of [
    ...[
      '0-0-0-0',
      '127-0-0-1',
      '10-0-0-1',
      '100-64-0-1',
      '169-254-169-254',
      '192-168-0-4',
      '172-31-1-1',
      '224-0-0-1',
      '300-8-8-8',
      '008-8-8-8',
    ].map((ip) => address.replace('8-8-8-8', ip)),
    address.replace('https:', 'http:'),
    address.replace('32400', '80'),
    address + '/',
    address + '?token=abc',
    address.replace('.plex.direct', '.example'),
    address + '@example.com',
    address + '#fragment',
    address + '/library/sections',
  ]) {
    const response = await verify(
      new Request(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin, machine: 'mock' }),
      }),
    )
    expect(response.status, origin).toBe(400)
    expect(await response.text()).toBe('')
  }
  expect((await verify(new Request(endpoint))).status).toBe(405)
  expect((await verify(new Request(endpoint, { method: 'POST', body: '{}' }))).status).toBe(415)
})
