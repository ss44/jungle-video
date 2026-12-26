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
export class PlexError extends Error {}
export type Server = {
  name: string
  clientIdentifier: string
  accessToken: string
  owned: boolean
  provides: string
  playerIds: Set<string>
  connections: { uri: string; local: boolean; relay: boolean }[]
}
export type Section = { key: string; title: string; type: 'movie' | 'show' }
export type Connection = { server: Server; origin: string; sections: Section[] }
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
export type PlexMovie = Movie & Video & { type: Section['type']; thumb?: string }
type Container = { Directory?: Section[]; Metadata?: Metadata[]; totalSize?: number; offset?: number }
type Metadata = {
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
  method = 'GET',
  image = false,
  timeout = 15000,
  target?: string,
) {
  client ??= deviceId()
  const response = await fetch(url, {
    method,
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    headers: {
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
      throw new PlexError('Plex denied access. Sign out and reconnect, or choose another server.')
    if (response.status === 429) throw new PlexError('Plex is busy. Wait a minute and try again.')
    if (response.status === 404 && url.startsWith(pins))
      throw new PlexError('This sign-in expired. Please start again.')
    throw new PlexError('Plex returned an error (' + response.status + '). Please try again.')
  }
  return response
}

export async function beginLogin(signal: AbortSignal) {
  const pin = await (await request(pins + '?strong=true', signal, undefined, 'POST')).json()
  if (!Number.isSafeInteger(pin.id) || !pin.code || !pin.expiresIn)
    throw new PlexError('Plex did not return a sign-in code.')
  const params = new URLSearchParams({
    clientID: client,
    code: pin.code,
    'context[device][product]': product,
  })
  const deadline = Date.now() + pin.expiresIn * 1000
  return {
    url: 'https://app.plex.tv/auth#?' + params,
    async finish() {
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        signal.throwIfAborted()
        const result = await (await request(pins + '/' + pin.id, signal)).json()
        if (typeof result.authToken === 'string' && result.authToken) return result.authToken as string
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
export async function connect(server: Server, signal: AbortSignal): Promise<Connection> {
  // Probe only URLs supplied by Plex for the selected server. Verify the
  // machine ID without a token before sending that server's access token.
  const candidates = server.connections.filter((c) => secureOrigin(c.uri))
  const rank = (c: Server['connections'][number]) => (c.relay ? 2 : c.local ? 0 : 1)
  for (const tier of [0, 1, 2]) {
    signal.throwIfAborted()
    const choices = candidates.filter((c) => rank(c) === tier)
    if (!choices.length) continue
    const cancel = new AbortController()
    const attempt = AbortSignal.any([signal, cancel.signal])
    try {
      return await Promise.any(
        choices.map(async (c) => {
          const origin = secureOrigin(c.uri)!
          const identity = await request(origin + '/identity', attempt, undefined, 'GET', false, 4200)
          const text = await identity.text()
          const machine = text.trimStart().startsWith('<')
            ? new DOMParser()
                .parseFromString(text, 'application/xml')
                .documentElement.getAttribute('machineIdentifier')
            : JSON.parse(text).MediaContainer?.machineIdentifier
          if (machine !== server.clientIdentifier) throw new Error('Identity mismatch')
          const response = await request(origin + '/library/sections', attempt, server.accessToken)
          const container: Container = (await response.json()).MediaContainer
          const sections = (container.Directory ?? []).filter(
            (s) => ['movie', 'show'].includes(s.type) && /^\d+$/.test(s.key),
          )
          return { server, origin, sections }
        }),
      )
    } catch (err) {
      signal.throwIfAborted()
      if (err instanceof AggregateError && err.errors.every((e) => e instanceof PlexError) && tier === 2)
        throw err.errors[0]
    } finally {
      cancel.abort()
    }
  }
  throw new PlexError(
    'No secure route to this server. Check that it’s online, allow local network access if prompted, or choose another server.',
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
    url:
      'https://app.plex.tv/desktop/#!/server/' +
      encodeURIComponent(connection.server.clientIdentifier) +
      '/details?key=' +
      encodeURIComponent('/library/metadata/' + key),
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
      'GET',
      false,
      30000,
    )
    const container: Container = (await response.json()).MediaContainer
    const rows = container.Metadata ?? []
    if (!rows.length) break
    const before = seen.size
    for (const row of rows) {
      if (!/^\d+$/.test(String(row.ratingKey)) || seen.has(String(row.ratingKey))) continue
      seen.add(String(row.ratingKey))
      yield { row, total: container.totalSize }
    }
    offset += rows.length
    if (container.totalSize != null ? offset >= container.totalSize : rows.length < size) break
    if (before === seen.size)
      throw new PlexError('The server repeated a page. Refresh this library to continue.')
  }
}
export async function readLibrary(
  connection: Connection,
  section: Section,
  signal: AbortSignal,
  progress: (count: number, total?: number) => void,
) {
  const items: PlexMovie[] = []
  const path = '/library/sections/' + section.key + '/all?sort=titleSort%3Aasc'
  for await (const { row, total } of pages(connection, path, signal)) {
    items.push(movie(row, items.length, connection, section))
    if (items.length % 200 === 0 || items.length === total) progress(items.length, total)
  }
  return items
}

export async function episodes(connection: Connection, key: string, signal: AbortSignal) {
  const entries: Episode[] = []
  for await (const { row } of pages(connection, '/library/metadata/' + key + '/allLeaves', signal)) {
    entries.push({
      ...video(row, connection),
      season: Number(row.parentIndex ?? 1),
      number: Number(row.index ?? entries.length + 1),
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
      const response = await request(
        connection.origin + path,
        signal,
        connection.server.accessToken,
        'GET',
        true,
      )
      const blob = await response.blob()
      if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(blob.type)) continue
      return await createImageBitmap(blob)
    } catch {
      signal.throwIfAborted()
    }
  }
}
