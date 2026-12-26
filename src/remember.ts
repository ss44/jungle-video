import type { Connection, PlexMovie } from './plex'
import { webLink } from './plex'

const prefix = 'aisle95:plex:'
const session = prefix + 'session'
const catalog = prefix + 'catalog'
const list = prefix + 'list:'
export type Session = { token: string; server?: string }

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function forget() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key)
  } catch {}
}
export function remembered(): Session | undefined {
  const value = read(session)
  if (
    typeof value?.token === 'string' &&
    value.token &&
    (value.server === undefined || typeof value.server === 'string')
  )
    return { token: value.token, server: value.server }
}
export function remember(value: Session) {
  if (write(session, value)) return true
  // Prefer the small session and favorites over cached metadata when space runs out.
  try {
    localStorage.removeItem(catalog)
  } catch {}
  return write(session, value)
}
export function favorites(server: string): Set<string> {
  const ids = read(list + server)
  return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [])
}
export function saveFavorites(server: string, saved: Set<string>) {
  const items = [...saved]
  if (write(list + server, items)) return true
  try {
    localStorage.removeItem(catalog)
  } catch {}
  return write(list + server, items)
}

function scope(connection: Connection) {
  return JSON.stringify([
    connection.server.clientIdentifier,
    connection.sections.map((s) => [s.key, s.type]),
  ])
}

export function cacheCatalog(connection: Connection, items: PlexMovie[]) {
  // Keep only metadata. Rebuild links and use freshly discovered server credentials on every visit.
  const rows = items.map(
    ({
      key,
      type,
      title,
      year,
      genre,
      rating,
      runtime,
      summary,
      thumb,
      duration,
      offset,
      watched,
      edition,
    }) => [
      key,
      type,
      title,
      year,
      genre,
      rating,
      runtime,
      summary,
      thumb,
      duration,
      offset,
      watched,
      edition,
    ],
  )
  const data = { scope: scope(connection), time: Date.now(), rows }
  if (write(catalog, data)) return true
  // Large libraries may not fit with full synopses.
  for (const row of rows) row[7] = ''
  return write(catalog, data)
}
export function cachedCatalog(connection: Connection): PlexMovie[] | undefined {
  const data = read(catalog)
  const age = typeof data?.time === 'number' ? Date.now() - data.time : Number.NaN
  if (
    data?.scope !== scope(connection) ||
    !Number.isFinite(age) ||
    age < 0 ||
    age > 15 * 60 * 1000 ||
    !Array.isArray(data.rows) ||
    !data.rows.length
  )
    return
  const items: PlexMovie[] = []
  for (const row of data.rows) {
    if (!Array.isArray(row)) return
    const [
      key,
      type,
      title,
      year,
      genre,
      rating,
      runtime,
      summary,
      thumb,
      duration,
      offset,
      watched,
      edition,
    ] = row
    if (
      typeof key !== 'string' ||
      !/^\d+$/.test(key) ||
      (type !== 'movie' && type !== 'show') ||
      ![title, year, genre, rating, runtime, summary].every((v) => typeof v === 'string') ||
      (thumb != null && typeof thumb !== 'string') ||
      (edition != null && typeof edition !== 'string') ||
      !Number.isFinite(duration) ||
      duration < 0 ||
      !Number.isFinite(offset) ||
      offset < 0 ||
      typeof watched !== 'boolean'
    )
      return
    items.push({
      id: items.length,
      key,
      type,
      title,
      year,
      genre,
      rating,
      runtime,
      summary,
      thumb: thumb ?? undefined,
      duration,
      offset: duration && offset >= duration ? 0 : offset,
      watched,
      edition: edition ?? undefined,
      url: webLink(connection.server.clientIdentifier, key),
    })
  }
  return items
}
