// Only check the public, unauthenticated identity. Never proxy arbitrary paths,
// forward browser headers, follow redirects or return server data to the caller.
import { get } from 'node:https'
import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'

export function publicAddress(origin) {
  if (typeof origin !== 'string') return
  const match = /^https:\/\/(\d{1,3}(?:-\d{1,3}){3})\.[a-f0-9]{32}\.plex\.direct:32400$/.exec(origin)
  if (!match) return
  const address = match[1].replaceAll('-', '.')
  if (!ipaddr.IPv4.isValidFourPartDecimal(address)) return
  const ip = ipaddr.IPv4.parse(address)
  if (ip.toString() === address && ip.range() === 'unicast') return address
}

async function identity(origin, address) {
  const signal = AbortSignal.timeout(5000)
  const { hostname } = new URL(origin)
  if ((await lookup(hostname, { family: 4 })).address !== address) throw new Error('Address mismatch')
  return new Promise((resolve, reject) => {
    get(
      origin + '/identity',
      {
        agent: false,
        signal,
        family: 4,
        lookup: (_name, _options, callback) => callback(null, address, 4),
        headers: { Accept: 'application/json' },
      },
      async (response) => {
        try {
          if (response.statusCode !== 200) throw new Error('Identity unavailable')
          let body = ''
          response.setEncoding('utf8')
          for await (const chunk of response) {
            body += chunk
            if (body.length > 16384) throw new Error('Invalid response')
          }
          resolve(JSON.parse(body).MediaContainer.machineIdentifier)
        } catch (error) {
          response.destroy()
          reject(error)
        }
      },
    ).on('error', reject)
  })
}

export default async function verify(request) {
  const result = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
  if (request.method !== 'POST') return result(405)
  if (request.headers.get('content-type') !== 'application/json') return result(415)
  if (Number(request.headers.get('content-length')) > 512) return result(413)
  const { origin, machine } = (await request.json().catch(() => null)) ?? {}
  const address = publicAddress(origin)
  if (!address || typeof machine !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(machine))
    return result(400)
  try {
    return result((await identity(origin, address)) === machine ? 204 : 409)
  } catch {
    return result(502)
  }
}
