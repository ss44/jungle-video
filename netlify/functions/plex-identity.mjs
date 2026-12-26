// Only check the public, unauthenticated identity. Never proxy arbitrary paths,
// forward browser headers, follow redirects or return server data to the caller.
import { get } from 'node:https'
import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'

const MAX_REQUEST_BYTES = 512
const MAX_RESPONSE_BYTES = 16384
const LOOKUP_TIMEOUT_MS = 5000
const RATE_WINDOW_MS = 60_000
const RATE_LIMIT = 30
const RATE_MAP_MAX = 1000
const requestsByIp = new Map()

export function publicAddress(origin) {
  if (typeof origin !== 'string') return
  const match = /^https:\/\/(\d{1,3}(?:-\d{1,3}){3})\.[a-f0-9]{32}\.plex\.direct:32400$/.exec(origin)
  if (!match) return
  const address = match[1].replaceAll('-', '.')
  if (!ipaddr.IPv4.isValidFourPartDecimal(address)) return
  const ip = ipaddr.IPv4.parse(address)
  if (ip.toString() === address && ip.range() === 'unicast') return address
}

function rateLimited(request) {
  const client =
    request.headers.get('x-nf-client-connection-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (!client) return false
  const now = Date.now()
  if (requestsByIp.size > RATE_MAP_MAX) {
    for (const [key, entry] of requestsByIp) if (now >= entry.reset) requestsByIp.delete(key)
    if (requestsByIp.size > RATE_MAP_MAX) requestsByIp.clear()
  }
  const entry = requestsByIp.get(client)
  if (!entry || now >= entry.reset) {
    requestsByIp.set(client, { count: 1, reset: now + RATE_WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > RATE_LIMIT
}

function sameOrigin(request) {
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') return false
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      if (origin !== new URL(request.url).origin) return false
    } catch {
      return false
    }
  }
  return true
}

async function readBoundedText(request, limit) {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        await reader.cancel().catch(() => {})
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

function extractMachineId(body) {
  const trimmed = body.trimStart()
  if (trimmed.startsWith('<')) {
    const tag = /^<MediaContainer\b([^>]*)>/.exec(trimmed)
    if (!tag) throw new Error('Invalid XML identity response')
    const attr = /\bmachineIdentifier=(?:"([^"]+)"|'([^']+)')/.exec(tag[1])
    return attr?.[1] ?? attr?.[2]
  }
  const parsed = JSON.parse(trimmed)
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON identity response')
  return parsed.MediaContainer?.machineIdentifier
}

async function lookupWithTimeout(hostname, signal) {
  let timer
  try {
    return await Promise.race([
      lookup(hostname, { family: 4 }),
      new Promise((_, reject) => {
        if (signal.aborted) {
          reject(signal.reason ?? new Error('Lookup aborted'))
          return
        }
        const onAbort = () => reject(signal.reason ?? new Error('Lookup timed out'))
        signal.addEventListener('abort', onAbort, { once: true })
        timer = () => signal.removeEventListener('abort', onAbort)
      }),
    ])
  } finally {
    timer?.()
  }
}

async function identity(origin, address) {
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT_MS)
  const { hostname } = new URL(origin)
  if ((await lookupWithTimeout(hostname, signal)).address !== address)
    throw new Error('Address mismatch')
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
          const chunks = []
          let size = 0
          for await (const chunk of response) {
            const bytes = typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength
            size += bytes
            if (size > MAX_RESPONSE_BYTES) throw new Error('Invalid response')
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
          }
          const body = Buffer.concat(chunks).toString('utf8')
          resolve(extractMachineId(body))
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
  if (!sameOrigin(request)) return result(403)
  if (rateLimited(request)) return result(429)
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') return result(415)
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null) {
    const parsedLength = Number(contentLength)
    if (!Number.isFinite(parsedLength) || parsedLength < 0 || parsedLength > MAX_REQUEST_BYTES)
      return result(413)
  }
  const raw = await readBoundedText(request, MAX_REQUEST_BYTES)
  if (raw === null) return result(413)
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    return result(400)
  }
  const { origin, machine } = payload && typeof payload === 'object' ? payload : {}
  const address = publicAddress(origin)
  if (!address || typeof machine !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(machine))
    return result(400)
  try {
    return result((await identity(origin, address)) === machine ? 204 : 409)
  } catch {
    return result(502)
  }
}
