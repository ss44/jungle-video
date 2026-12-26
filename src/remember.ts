import type { Connection, PlexMovie } from './plex'
import { webLink } from './plex'

const prefix = 'aisle95:plex:'
const session = prefix + 'session'
const catalog = prefix + 'catalog'
const list = prefix + 'list:'
const prefsPrefix = prefix + 'prefs:'
export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const SHORT_SESSION_TTL_MS = 24 * 60 * 60 * 1000

export type Session = {
  token: string
  server?: string
  accountId?: string
  accountName?: string
  restricted?: boolean
  expiresAt?: number
}

export type ServerPrefs = {
  sign?: string
  disabledSections?: string[]
  saveList?: boolean
}

let sessionExpired = false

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
export function forgetCatalogCache() {
  try {
    localStorage.removeItem(catalog)
  } catch {}
}
export function wasSessionExpired() {
  const expired = sessionExpired
  sessionExpired = false
  return expired
}
export function remembered(): Session | undefined {
  const value = read(session)
  if (
    typeof value?.token === 'string' &&
    value.token &&
    (value.server === undefined || typeof value.server === 'string')
  ) {
    if (
      typeof value.expiresAt === 'number' &&
      Number.isFinite(value.expiresAt) &&
      value.expiresAt <= Date.now()
    ) {
      forget()
      sessionExpired = true
      return undefined
    }
    return {
      token: value.token,
      server: value.server,
      accountId: typeof value.accountId === 'string' ? value.accountId : undefined,
      accountName: typeof value.accountName === 'string' ? value.accountName : undefined,
      restricted: typeof value.restricted === 'boolean' ? value.restricted : undefined,
      expiresAt: typeof value.expiresAt === 'number' ? value.expiresAt : undefined,
    }
  }
  return undefined
}
export function remember(value: Session, ttlMs = DEFAULT_SESSION_TTL_MS) {
  const payload: Session = {
    ...value,
    expiresAt: value.expiresAt ?? Date.now() + ttlMs,
  }
  if (write(session, payload)) return true
  // Prefer the small session and favorites over cached metadata when space runs out.
  try {
    localStorage.removeItem(catalog)
  } catch {}
  return write(session, payload)
}

function listKey(server: string, accountId?: string) {
  return accountId ? `${list}${accountId}:${server}` : `${list}${server}`
}
function prefsKey(server: string, accountId?: string) {
  return accountId ? `${prefsPrefix}${accountId}:${server}` : `${prefsPrefix}${server}`
}

export function favorites(server: string, accountId?: string): Set<string> {
  const ids = read(listKey(server, accountId))
  return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [])
}
export function saveFavorites(server: string, saved: Set<string>, accountId?: string) {
  const items = [...saved]
  const key = listKey(server, accountId)
  if (write(key, items)) return true
  try {
    localStorage.removeItem(catalog)
  } catch {}
  return write(key, items)
}
export function clearFavorites(server: string, accountId?: string) {
  try {
    localStorage.removeItem(listKey(server, accountId))
  } catch {}
}

export function loadServerPrefs(server: string, accountId?: string): ServerPrefs {
  const data = read(prefsKey(server, accountId))
  if (!data || typeof data !== 'object') return {}
  return {
    sign: typeof data.sign === 'string' ? data.sign.slice(0, 60) : undefined,
    disabledSections: Array.isArray(data.disabledSections)
      ? data.disabledSections.filter((s: unknown): s is string => typeof s === 'string')
      : undefined,
    saveList: typeof data.saveList === 'boolean' ? data.saveList : undefined,
  }
}

export function saveServerPrefs(server: string, prefs: ServerPrefs, accountId?: string) {
  const clean: ServerPrefs = {
    sign: prefs.sign?.trim().slice(0, 60) || undefined,
    disabledSections: prefs.disabledSections?.length ? [...new Set(prefs.disabledSections)] : undefined,
    saveList: prefs.saveList,
  }
  if (!clean.sign && !clean.disabledSections && clean.saveList === undefined) {
    try {
      localStorage.removeItem(prefsKey(server, accountId))
    } catch {}
    return true
  }
  return write(prefsKey(server, accountId), clean)
}

function scope(connection: Connection, accountId?: string) {
  return JSON.stringify([
    accountId ?? '',
    connection.server.clientIdentifier,
    connection.sections.map((s) => [s.key, s.type]),
  ])
}

export function cacheCatalog(connection: Connection, items: PlexMovie[], accountId?: string) {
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
      addedAt,
      lastViewedAt,
      ratingScore,
      guids,
      collections,
      sectionKey,
      sectionTitle,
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
      addedAt,
      lastViewedAt,
      ratingScore,
      guids,
      collections,
      sectionKey,
      sectionTitle,
    ],
  )
  const data = { scope: scope(connection, accountId), time: Date.now(), rows }
  if (write(catalog, data)) return true
  // Large libraries may not fit with full synopses.
  for (const row of rows) row[7] = ''
  return write(catalog, data)
}
export function cachedCatalog(connection: Connection, accountId?: string): PlexMovie[] | undefined {
  const data = read(catalog)
  const age = typeof data?.time === 'number' ? Date.now() - data.time : Number.NaN
  if (
    data?.scope !== scope(connection, accountId) ||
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
      addedAt,
      lastViewedAt,
      ratingScore,
      guids,
      collections,
      sectionKey,
      sectionTitle,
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
      addedAt: typeof addedAt === 'number' && Number.isFinite(addedAt) ? addedAt : undefined,
      lastViewedAt:
        typeof lastViewedAt === 'number' && Number.isFinite(lastViewedAt) ? lastViewedAt : undefined,
      ratingScore:
        typeof ratingScore === 'number' && Number.isFinite(ratingScore) ? ratingScore : undefined,
      guids: Array.isArray(guids)
        ? guids.filter((g): g is string => typeof g === 'string')
        : undefined,
      collections: Array.isArray(collections)
        ? collections.filter((c): c is string => typeof c === 'string')
        : undefined,
      sectionKey: typeof sectionKey === 'string' ? sectionKey : undefined,
      sectionTitle: typeof sectionTitle === 'string' ? sectionTitle : undefined,
      url: webLink(connection.server.clientIdentifier, key),
    })
  }
  return items
}
