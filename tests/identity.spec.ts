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
  // Charset parameter on JSON content-type is accepted (reaches payload validation -> 400).
  expect(
    (
      await verify(
        new Request(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ origin: 'https://invalid.example', machine: 'mock' }),
        }),
      )
    ).status,
  ).toBe(400)
})

test('the identity helper enforces body size cap, same-origin checks, and rate limits', async () => {
  // Oversized streaming body without Content-Length header must still return 413.
  const huge = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('x'.repeat(1024)))
      controller.close()
    },
  })
  const chunked = new Request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: huge,
    duplex: 'half',
  } as RequestInit)
  expect((await verify(chunked)).status).toBe(413)

  // Malformed Content-Length must be rejected with 413.
  expect(
    (
      await verify(
        new Request(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': 'not-a-number' },
          body: '{}',
        }),
      )
    ).status,
  ).toBe(413)

  // Cross-origin and cross-site requests must be rejected with 403.
  expect(
    (
      await verify(
        new Request(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({ origin: address, machine: 'mock' }),
        }),
      )
    ).status,
  ).toBe(403)
  expect(
    (
      await verify(
        new Request(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Sec-Fetch-Site': 'cross-site',
          },
          body: JSON.stringify({ origin: address, machine: 'mock' }),
        }),
      )
    ).status,
  ).toBe(403)

  // Rate limiting trips at >30 requests per IP within a minute.
  let throttled = 0
  for (let i = 0; i < 35; i++) {
    const res = await verify(
      new Request(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-nf-client-connection-ip': '203.0.113.99',
        },
        body: JSON.stringify({ origin: 'https://invalid.example', machine: 'mock' }),
      }),
    )
    if (res.status === 429) throttled++
  }
  expect(throttled).toBeGreaterThan(0)
})
