import type { Collection } from './collection'
import { normalizeGuid, normalizeTitle } from './discovery'

// Privacy-preserving explicit shelf invite helper.
// Encodes ONLY public external IDs or title+year pairs in the URL hash — never
// Plex tokens, server identifiers, machine IDs, or private server URLs.
export type ShelfInvite = {
  label: string
  items: { guid?: string; title?: string; year?: string }[]
}

const inviteHashPrefix = '#invite='

export function createInviteLink(collection: Collection, label = 'Shared Shelf'): string {
  const entries: ShelfInvite['items'] = []
  for (const id of collection.order) {
    const k = collection.stableKey(id)
    if (!k || !collection.saved.has(k)) continue
    const item = collection.items[id]
    if (!item) continue
    const guid =
      'guids' in item && Array.isArray(item.guids) && item.guids[0]
        ? normalizeGuid(item.guids[0])
        : undefined
    entries.push(guid ? { guid } : { title: item.title.slice(0, 80), year: item.year })
    if (entries.length >= 24) break
  }
  const payload: ShelfInvite = {
    label: label.trim().slice(0, 48) || 'Shared Shelf',
    items: entries,
  }
  const json = JSON.stringify(payload)
  const encoded = btoa(unescape(encodeURIComponent(json)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  return location.origin + location.pathname + inviteHashPrefix + encoded
}

export function parseInviteHash(hash: string): ShelfInvite | undefined {
  if (!hash.startsWith(inviteHashPrefix)) return undefined
  try {
    const raw = hash.slice(inviteHashPrefix.length).replaceAll('-', '+').replaceAll('_', '/')
    const padded = raw + '='.repeat((4 - (raw.length % 4)) % 4)
    const json = decodeURIComponent(escape(atob(padded)))
    const data: unknown = JSON.parse(json)
    if (!data || typeof data !== 'object') return undefined
    const obj = data as Record<string, unknown>
    if (!Array.isArray(obj.items)) return undefined
    const items = obj.items
      .slice(0, 24)
      .map((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return undefined
        const e = entry as Record<string, unknown>
        const guid = typeof e.guid === 'string' ? normalizeGuid(e.guid) : undefined
        const title = typeof e.title === 'string' ? e.title.trim().slice(0, 80) : undefined
        const year = typeof e.year === 'string' ? e.year.trim().slice(0, 8) : undefined
        if (!guid && !title) return undefined
        return { guid, title, year }
      })
      .filter((e): e is NonNullable<typeof e> => !!e)
    return {
      label:
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim().slice(0, 48)
          : 'Shared Shelf',
      items,
    }
  } catch {
    return undefined
  }
}

export function matchInviteInCollection(collection: Collection, invite: ShelfInvite): number[] {
  const guids = new Set(invite.items.map((i) => i.guid).filter((g): g is string => !!g))
  const titles = new Set(
    invite.items.filter((i) => i.title).map((i) => `${normalizeTitle(i.title!)}:${i.year ?? ''}`),
  )
  const matched: number[] = []
  for (const id of collection.order) {
    const item = collection.items[id]
    if (!item) continue
    const itemGuids = 'guids' in item && Array.isArray(item.guids) ? item.guids : []
    const byGuid = itemGuids.some((g) => guids.has(g))
    const byTitle = titles.has(`${normalizeTitle(item.title)}:${item.year}`)
    if (byGuid || byTitle) matched.push(id)
  }
  return matched
}
