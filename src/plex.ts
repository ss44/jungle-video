import ipaddr from 'ipaddr.js'
import type { Movie } from './catalog'

const product = 'Aisle 95'
const pins = 'https://plex.tv/api/v2/pins'
const resources = 'https://clients.plex.tv/api/v2/resources?includeHttps=1&includeRelay=1&includeIPv6=1'
function deviceId() {
  const key = 'aisle95:device'
  const id = crypto.randomUUID()
  try {
    const stored = localStorage.getItem(key)
    if (stored && /^[a-f0-9-]{36}$/.test(stored)) return stored
    localStorage.setItem(key, id)
  } catch {
    /* A temporary identifier works in a private tab. */
  }
  return id
}
let client: string
export class PlexError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}
export type Server = {
  name: string
  clientIdentifier: string
  accessToken: string
  owned: boolean
  provides: string
  playerIds: Set<string>
  connections: { uri: string; address?: string; local: boolean; relay?: boolean }[]
}
export type Section = { key: string; title: string; type: 'movie' | 'show' }
export type Connection = { server: Server; origin: string; local: boolean; sections: Section[] }
export type Video = {
  key: string
  title: string
  url: string
  duration: number
  offset: number
  watched: boolean
}
export type Episode = Video & {
  season: number
  number: number
  summary: string
  lastViewed: number
}
export type PlexMovie = Movie & Video & { type: Section['type']; thumb?: string; edition?: string }
type Container = { Directory?: Section[]; Metadata?: Metadata[]; totalSize?: number; offset?: number }
type Metadata = {
  editionTitle?: string
  ratingKey: string
  title: string
  year?: number
  summary?: string
  contentRating?: string
  thumb?: string
  Genre?: { tag: string }[]
  duration?: number
  childCount?: number
  parentIndex?: number
  index?: number
  viewCount?: number
  viewOffset?: number
  lastViewedAt?: number
}

export async function request(
  url: string,
  signal: AbortSignal,
  token?: string,
  { method = 'GET', image = false, timeout = 15000, local = false, identity = false, target = '' } = {},
) {
  client ??= deviceId()
  const response = await fetch(url, {
    method,
    // Also constrain DNS results in browsers that support address space checks.
    ...(!local && { targetAddressSpace: 'public' }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    // The public identity check needs no custom headers or CORS preflight.
    headers: identity
      ? { Accept: 'application/json' }
      : {
          Accept: image ? 'image/*' : 'application/json',
          'X-Plex-Client-Identifier': client,
          'X-Plex-Product': product,
          'X-Plex-Version': '1.0',
          ...(token ? { 'X-Plex-Token': token } : {}),
          ...(target ? { 'X-Plex-Target-Client-Identifier': target } : {}),
        },
  })
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new PlexError(
        'Plex denied access. Sign out and reconnect, or choose another server.',
        response.status,
      )
    if (response.status === 429)
      throw new PlexError('Plex is busy. Wait a minute and try again.', response.status)
    if (response.status === 404 && url.startsWith(pins))
      throw new PlexError('This sign-in expired. Please start again.', response.status)
    throw new PlexError(
      'Plex returned an error (' + response.status + '). Please try again.',
      response.status,
    )
  }
  return response
}

const pendingLogin = 'aisle95:pending-login'
const returnHash = '#plex-return'

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function checkPin(id: number, signal: AbortSignal) {
  const result = await (await request(pins + '/' + id, signal)).json().catch(() => null)
  if (typeof result?.authToken === 'string' && result.authToken) return result.authToken as string
}

export function takeLogin() {
  if (location.hash !== returnHash) return
  history.replaceState(null, '', location.pathname + location.search)
  try {
    const saved = sessionStorage.getItem(pendingLogin)
    sessionStorage.removeItem(pendingLogin)
    if (!saved) return null
    const pending = JSON.parse(saved)
    if (
      pending &&
      typeof pending === 'object' &&
      Number.isSafeInteger(pending.id) &&
      pending.id > 0 &&
      Number.isFinite(pending.deadline) &&
      pending.deadline > Date.now() &&
      typeof pending.client === 'string' &&
      pending.client.length > 0
    ) {
      client = pending.client
      return pending.id as number
    }
  } catch {
    // A missing or invalid pending session requires a fresh sign-in.
  }
  return null
}

export async function completeLogin(id: number | null, signal: AbortSignal) {
  if (id === null) throw new PlexError('This sign-in expired or was cancelled. Please start again.')
  const token = await checkPin(id, signal)
  if (!token) throw new PlexError('Plex didn’t approve this sign-in. Please start again.')
  return token
}

export async function beginLogin(signal: AbortSignal) {
  const pin = await (
    await request(pins + '?strong=true', signal, undefined, { method: 'POST' })
  )
    .json()
    .catch(() => null)
  signal.throwIfAborted()
  if (
    !pin ||
    typeof pin !== 'object' ||
    !Number.isSafeInteger(pin.id) ||
    pin.id <= 0 ||
    typeof pin.code !== 'string' ||
    !pin.code ||
    typeof pin.expiresIn !== 'number' ||
    !Number.isFinite(pin.expiresIn) ||
    pin.expiresIn <= 0
  )
    throw new PlexError('Plex did not return a sign-in code.')
  const params = new URLSearchParams({
    clientID: client,
    code: pin.code,
    'context[device][product]': product,
  })
  const deadline = Date.now() + pin.expiresIn * 1000
  const auth = 'https://app.plex.tv/auth#?'
  try {
    // Keep only the pending PIN ID and client context in this tab. Never accept
    // a PIN ID from the return URL or persist an approval code or token.
    sessionStorage.setItem(pendingLogin, JSON.stringify({ id: pin.id, client, deadline }))
    signal.addEventListener('abort', () => sessionStorage.removeItem(pendingLogin), { once: true })
    params.set('forwardUrl', location.origin + location.pathname + returnHash)
    return { url: auth + params }
  } catch {
    // Without tab storage, keep the original page alive to check the PIN.
  }
  return {
    url: auth + params,
    async finish() {
      while (Date.now() < deadline) {
        await wait(1500, signal)
        const token = await checkPin(pin.id, signal)
        if (token) return token
      }
      throw new PlexError('This sign-in expired. Please start again.')
    },
  }
}

export async function discover(token: string, signal: AbortSignal): Promise<Server[]> {
  const devices: Omit<Server, 'playerIds'>[] = await (await request(resources, signal, token)).json()
  const playerIds = new Set(
    devices
      .filter((d) => d.owned && d.provides?.split(',').includes('player'))
      .map((d) => d.clientIdentifier),
  )
  return devices
    .filter((s) => s.provides?.split(',').includes('server') && s.clientIdentifier && s.accessToken)
    .map((s) => ({ ...s, playerIds }))
    .sort((a, b) => Number(b.owned) - Number(a.owned) || a.name.localeCompare(b.name))
}

function secureOrigin(uri: string) {
  try {
    const url = new URL(uri)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    )
      return url.origin
  } catch {
    /* Ignore invalid connection candidates. */
  }
}

function isNonPublicIp(candidate: string): boolean | undefined {
  if (ipaddr.IPv4.isValidFourPartDecimal(candidate)) {
    return ipaddr.IPv4.parse(candidate).range() !== 'unicast'
  }
  if (ipaddr.IPv6.isValid(candidate)) {
    const ip = ipaddr.IPv6.parse(candidate)
    return ip.isIPv4MappedAddress() ? ip.toIPv4Address().range() !== 'unicast' : ip.range() !== 'unicast'
  }
  if (ipaddr.isValid(candidate)) {
    return ipaddr.process(candidate).range() !== 'unicast'
  }
  return undefined
}

export function localHost(host: string) {
  const name = host
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
  if (!name) return true
  const directIp = isNonPublicIp(name)
  if (directIp !== undefined) return directIp
  if (!name.includes('.') || /(^|\.)(localhost|local|lan|home|internal|arpa)$/.test(name)) return true
  if (name.endsWith('.plex.direct')) {
    const label = name.split('.')[0]
    if (!label) return true
    const ipv4 = isNonPublicIp(label.replaceAll('-', '.'))
    if (ipv4 !== undefined) return ipv4
    const ipv6 = isNonPublicIp(label.replaceAll('-', ':'))
    if (ipv6 !== undefined) return ipv6
  }
  return false
}

export function serverRoutes(server: Server) {
  const remote: string[] = [],
    relay: string[] = [],
    local: string[] = []
  for (const c of server.connections ?? []) {
    const origin = secureOrigin(c.uri)
    if (!origin) continue
    if (c.local !== false || localHost(new URL(origin).hostname) || (c.address && localHost(c.address)))
      local.push(origin)
    else if (c.relay) relay.push(origin)
    else remote.push(origin)
  }
  return { remote, relay, local }
}

async function localAccessDenied() {
  // Browsers that don't implement this permission still get a normal connection attempt.
  for (const name of ['local-network', 'local-network-access']) {
    try {
      return (await navigator.permissions.query({ name: name as PermissionName })).state === 'denied'
    } catch {
      // Older Chromium versions use the combined permission.
    }
  }
  return false
}

async function verifyIdentity(server: Server, origin: string, local: boolean, signal: AbortSignal) {
  const mismatch = 'The server identity didn’t match. Refresh the server list and try again.'
  let text: string
  try {
    const identity = await request(origin + '/identity', signal, undefined, {
      identity: true,
      local,
      timeout: local ? 30000 : 6000,
    })
    text = await identity.text()
  } catch (err) {
    signal.throwIfAborted()
    // Some PMS versions only let Plex Web read anonymous responses. Keep
    // authenticated traffic in this browser and never forward local addresses.
    if (
      local ||
      !(err instanceof TypeError) ||
      !/^https:\/\/\d{1,3}(?:-\d{1,3}){3}\.[a-f0-9]{32}\.plex\.direct:32400$/.test(origin)
    )
      throw err
    const result = await fetch('/.netlify/functions/plex-identity', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, machine: server.clientIdentifier }),
    })
    if (result.status === 409) throw new PlexError(mismatch)
    if (result.status !== 204) throw err
    return
  }
  const trimmed = text.trimStart()
  let machine: string | null | undefined
  if (trimmed.startsWith('<')) {
    const doc = new DOMParser().parseFromString(trimmed, 'application/xml')
    if (doc.querySelector('parsererror') || doc.documentElement.tagName !== 'MediaContainer')
      throw new Error('Unexpected identity response')
    machine = doc.documentElement.getAttribute('machineIdentifier')
  } else {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error('Unexpected identity response')
    }
    const container =
      parsed && typeof parsed === 'object'
        ? (parsed as { MediaContainer?: unknown }).MediaContainer
        : null
    if (!container || typeof container !== 'object') throw new Error('Unexpected identity response')
    machine = (container as { machineIdentifier?: string }).machineIdentifier
  }
  if (machine !== server.clientIdentifier) throw new PlexError(mismatch)
}

export async function fetchSections(
  server: Server,
  origin: string,
  local: boolean,
  signal: AbortSignal,
): Promise<Section[]> {
  const response = await request(origin + '/library/sections', signal, server.accessToken, { local })
  const parsed = await response.json().catch(() => null)
  const container: Container | undefined =
    parsed && typeof parsed === 'object'
      ? (parsed as { MediaContainer?: Container }).MediaContainer
      : undefined
  if (!container || typeof container !== 'object')
    throw new PlexError('The server returned an unreadable library list.')
  return (container.Directory ?? []).filter(
    (s) => (s.type === 'movie' || s.type === 'show') && /^\d+$/.test(s.key),
  )
}

async function tryConnection(
  server: Server,
  origin: string,
  local: boolean,
  signal: AbortSignal,
): Promise<Connection> {
  await verifyIdentity(server, origin, local, signal)
  try {
    const sections = await fetchSections(server, origin, local, signal)
    return { server, origin, local, sections }
  } catch (err) {
    signal.throwIfAborted()
    if (err instanceof PlexError) throw err
    throw new PlexError(
      'Connected to the server, but couldn’t read its libraries. Check library access in Plex Web.',
    )
  }
}

export async function connect(server: Server, signal: AbortSignal, local = false): Promise<Connection> {
  const routes = serverRoutes(server)
  let failure: PlexError | undefined
  for (const choices of local ? [routes.local] : [routes.remote, routes.relay]) {
    signal.throwIfAborted()
    if (!choices.length) continue
    const cancel = new AbortController()
    const attempt = AbortSignal.any([signal, cancel.signal])
    try {
      return await Promise.any(choices.map((origin) => tryConnection(server, origin, local, attempt)))
    } catch (err) {
      signal.throwIfAborted()
      if (!(err instanceof AggregateError)) throw err
      failure ??= err.errors.find((e) => e instanceof PlexError)
    } finally {
      cancel.abort()
    }
  }
  if (failure) throw failure
  if (local && (await localAccessDenied()))
    throw new PlexError(
      'Couldn’t connect locally. Allow local network access in site settings, then try again. If this browser blocks access, use the localhost build on your server’s network.',
    )
  if (local)
    throw new PlexError(
      'Couldn’t reach this server locally. Check that it’s online, you’re on the same network and your browser allows local access.',
    )
  if (!routes.remote.length && !routes.relay.length)
    throw new PlexError(
      routes.local.length
        ? 'Plex only lists a local HTTPS connection for this server.'
        : 'Plex didn’t list a secure connection. Check the server’s secure connection settings.',
    )
  throw new PlexError(
    'Couldn’t reach this server remotely. Check that it’s online and available in Plex Web.',
  )
}

export function webLink(server: string, key: string) {
  return (
    'https://app.plex.tv/desktop/#!/server/' +
    encodeURIComponent(server) +
    '/details?key=' +
    encodeURIComponent('/library/metadata/' + key)
  )
}

function video(m: Metadata, connection: Connection): Video {
  const key = String(m.ratingKey)
  const duration = Math.max(0, Number(m.duration) || 0)
  const offset = Math.max(0, Math.floor(Number(m.viewOffset) || 0))
  return {
    key,
    title: m.title || 'Untitled',
    duration,
    offset: duration && offset >= duration ? 0 : offset,
    watched: Number(m.viewCount) > 0,
    url: webLink(connection.server.clientIdentifier, key),
  }
}
function movie(m: Metadata, index: number, connection: Connection, section: Section): PlexMovie {
  const seasons = m.childCount
  return {
    ...video(m, connection),
    type: section.type,
    id: index,
    year: String(m.year || ''),
    rating: m.contentRating || '',
    genre:
      m.Genre?.map((g) => g.tag)
        .filter(Boolean)
        .join(' / ') || (section.type === 'show' ? 'TV' : 'Movie'),
    runtime:
      section.type === 'show'
        ? seasons
          ? seasons + ' season' + (seasons === 1 ? '' : 's')
          : 'TV series'
        : m.duration
          ? Math.round(m.duration / 60000) + ' min'
          : '',
    summary: m.summary || 'No synopsis available.',
    thumb: m.thumb,
    edition: m.editionTitle,
  }
}

async function* pages(connection: Connection, path: string, signal: AbortSignal) {
  const seen = new Set<string>()
  let offset = 0
  const size = 200
  while (true) {
    const query = new URLSearchParams({
      'X-Plex-Container-Start': String(offset),
      'X-Plex-Container-Size': String(size),
    })
    const response = await request(
      connection.origin + path + (path.includes('?') ? '&' : '?') + query,
      signal,
      connection.server.accessToken,
      { timeout: 30000, local: connection.local },
    )
    const parsed = await response.json().catch(() => null)
    const container: Container | undefined =
      parsed && typeof parsed === 'object'
        ? (parsed as { MediaContainer?: Container }).MediaContainer
        : undefined
    if (!container || typeof container !== 'object')
      throw new PlexError('The server returned an unreadable library page.')
    const rows = Array.isArray(container.Metadata) ? container.Metadata : []
    const totalSize =
      container.totalSize != null && Number.isFinite(Number(container.totalSize))
        ? Number(container.totalSize)
        : undefined
    signal.throwIfAborted()
    if (!rows.length) {
      if (offset < (totalSize ?? 0)) throw new PlexError('The server returned an incomplete library.')
      break
    }
    const batch = rows.filter((row) => {
      const key = String(row.ratingKey)
      if (!/^\d+$/.test(key) || seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (!batch.length)
      throw new PlexError('The server repeated a page. Refresh this library to continue.')
    yield { batch, total: totalSize }
    offset += rows.length
    if (totalSize != null ? offset >= totalSize : rows.length < size) break
    signal.throwIfAborted()
  }
}
export async function* readLibrary(connection: Connection, section: Section, signal: AbortSignal) {
  const path = '/library/sections/' + section.key + '/all?sort=titleSort%3Aasc'
  for await (const { batch, total } of pages(connection, path, signal)) {
    yield { items: batch.map((row) => movie(row, -1, connection, section)), total }
  }
}

function parseIndex(value: unknown, fallback: number) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
}

export async function episodes(connection: Connection, key: string, signal: AbortSignal) {
  const entries: Episode[] = []
  for await (const { batch } of pages(connection, '/library/metadata/' + key + '/allLeaves', signal)) {
    for (const row of batch)
      entries.push({
        ...video(row, connection),
        season: parseIndex(row.parentIndex, 1),
        number: parseIndex(row.index, entries.length + 1),
        summary: row.summary || '',
        lastViewed: Number(row.lastViewedAt) || 0,
      })
  }
  return entries.sort((a, b) => a.season - b.season || a.number - b.number)
}

export function suggestedEpisode(episodes: Episode[]) {
  const regular = episodes.filter((e) => e.season !== 0)
  const choices = regular.length ? regular : episodes
  const resume = choices.filter((e) => e.offset > 0).sort((a, b) => b.lastViewed - a.lastViewed)[0]
  return resume ?? choices.find((e) => !e.watched) ?? choices[0]
}

export async function getPoster(connection: Connection, thumb: string, signal: AbortSignal) {
  // Do not let arbitrary metadata specify a destination for authenticated requests.
  if (!/^\/library\/metadata\/\d+\/thumb(?:\/\d+)?$/.test(thumb)) return
  const params = new URLSearchParams({ width: '416', height: '624', minSize: '1', url: thumb })
  for (const path of ['/photo/:/transcode?' + params, thumb]) {
    try {
      const response = await request(connection.origin + path, signal, connection.server.accessToken, {
        image: true,
        local: connection.local,
      })
      const blob = await response.blob()
      const mime = (blob.type.split(';')[0] ?? '').trim().toLowerCase()
      if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(mime)) continue
      return await createImageBitmap(blob)
    } catch {
      signal.throwIfAborted()
    }
  }
}
