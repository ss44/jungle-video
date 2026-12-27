import { paint, colors, type loadCovers } from './art'
import { catalog, featured, type Movie } from './catalog'
import { fetchDiscoveryPoster, type DiscoverySnapshot, type DiscoveryTitle } from './discovery'
import { getPoster, type Connection, type PlexMovie } from './plex'
import { Floor } from './floor'

type Tape = Awaited<ReturnType<typeof loadCovers>>[number]

export type ServerBranding = {
  sign?: string
  disabledSections?: Set<string>
}

export type Collection = {
  order: number[]
  server?: string
  label: string
  tape: (id: number) => Tape
  saved: Set<string>
  remember?: boolean
  saveList?: boolean
  accountId?: string
  accountName?: string
  restricted?: boolean
  discovery?: boolean
  branding?: ServerBranding
  stableKey: (id: number) => string | undefined
  dispose: () => void
  posters: (ids: number[], draw: (id: number, tape: Tape) => void, signal: AbortSignal) => void
} & (
  | {
      connection: Connection
      items: PlexMovie[]
      floor: Floor
      invalidate: (ids: Set<number>) => void
    }
  | { connection?: undefined; items: (Movie | DiscoveryTitle)[]; floor?: undefined }
)

export function demo(art: Tape[]): Collection {
  return {
    items: catalog,
    order: featured,
    label: 'New Releases',
    stableKey: (id) => (catalog[id] ? 'demo:' + id : undefined),
    tape: (id) => art[id]!,
    saved: new Set(),
    dispose() {
      for (const { cover, spine } of art) {
        cover.dispose()
        spine.dispose()
      }
    },
    posters() {},
  }
}

function caseArt(item: Movie, poster?: ImageBitmap) {
  const accent = colors[item.id % colors.length]!
  const cover = paint(320, 480, (c) => {
    if (poster) {
      c.drawImage(poster, 0, 0, 320, 480)
      return
    }
    const bg = c.createLinearGradient(0, 0, 170, 480)
    bg.addColorStop(0, '#182753')
    bg.addColorStop(1, '#081025')
    c.fillStyle = bg
    c.fillRect(0, 0, 320, 480)
    c.fillStyle = accent
    for (let i = 0; i < 3; i++) c.fillRect(18, 40 + i * 12, 284, 7)
    c.fillStyle = accent
    c.font = '36px Anton'
    c.textAlign = 'center'
    const words = item.title.split(' ')
    const lines: string[] = []
    for (const word of words) {
      const last = lines.length - 1
      if (last >= 0 && c.measureText(lines[last] + ' ' + word).width < 275) lines[last] += ' ' + word
      else lines.push(word)
    }
    lines
      .slice(0, 5)
      .forEach((line, i) =>
        c.fillText(line, 160, 250 + (i - (Math.min(5, lines.length) - 1) / 2) * 44, 285),
      )
    c.font = '600 21px Barlow'
    c.fillStyle = '#fff'
    c.fillText('VHS    /    ' + (item.year || 'JUNGLE VIDEO'), 160, 440)
  })
  const spine = paint(80, 400, (c) => {
    c.fillStyle = '#10182d'
    c.fillRect(0, 0, 80, 400)
    c.fillStyle = accent
    c.fillRect(2, 9, 76, 6)
    c.fillRect(2, 380, 76, 6)
    c.translate(40, 200)
    c.rotate(Math.PI / 2)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '36px Anton'
    c.fillText(item.title.toUpperCase(), 0, 0, 340)
  })
  return { cover, spine }
}

export async function discoveryCollection(
  snapshot: DiscoverySnapshot,
  signal: AbortSignal,
): Promise<Collection | undefined> {
  if (signal.aborted) return
  const titles = [...snapshot.trending.slice(0, 10), ...snapshot.comingSoon.slice(0, 4)]
  if (!titles.length) return
  const downloaded = await Promise.all(
    titles.map(async (item) => ({
      item,
      poster: item.posterUrl ? await fetchDiscoveryPoster(item.posterUrl, signal) : undefined,
    })),
  )
  try {
    if (signal.aborted) return
    const ready = downloaded.flatMap(({ item, poster }) => (poster ? [{ item, poster }] : []))
    if (ready.length < Math.min(titles.length, 12)) return
    const items: DiscoveryTitle[] = ready.map(({ item }, id) => ({ ...item, id }))
    const art = items.map((item, id) => caseArt(item, ready[id]?.poster))
    return {
      items,
      order: items.map((item) => item.id),
      label: 'Featured Movies & TV',
      discovery: true,
      saved: new Set(),
      stableKey: (id) => items[id]?.stableId,
      tape: (id) => art[id]!,
      dispose() {
        for (const { cover, spine } of art) {
          cover.dispose()
          spine.dispose()
        }
      },
      posters() {},
    }
  } finally {
    for (const { poster } of downloaded) poster?.close()
  }
}

export function plexCollection(
  connection: Connection,
  slots: Map<string, number>,
  saved: Set<string>,
  remember: boolean,
  options: {
    accountId?: string
    accountName?: string
    restricted?: boolean
    branding?: ServerBranding
    saveList?: boolean
  } = {},
) {
  const type = connection.sections.every((section) => section.type === 'show') ? 'show' : 'movie'
  const floor = new Floor(type, slots)
  const items = floor.items
  const art = new Map<number, Tape>()
  const loaded = new Set<number>()
  const users = new Map<number, number>()
  const pending = new Map<number, { controller: AbortController; promise: Promise<boolean> }>()
  function tape(id: number) {
    if (!art.has(id)) {
      const item = items[id]
      if (!item) throw new Error(`Missing catalog item at slot ${id}`)
      art.set(id, caseArt(item))
    }
    return art.get(id)!
  }
  function release(id: number) {
    const job = pending.get(id)
    if (job) {
      job.controller.abort()
      pending.delete(id)
    }
    const old = art.get(id)
    old?.cover.dispose()
    old?.spine.dispose()
    art.delete(id)
    loaded.delete(id)
  }
  function loadPoster(id: number, item: PlexMovie): Promise<boolean> {
    const existing = pending.get(id)
    if (existing) return existing.promise
    const controller = new AbortController()
    const promise = (async () => {
      const image = await getPoster(connection, item.thumb!, controller.signal).catch(() => undefined)
      if (!image) return false
      try {
        if (controller.signal.aborted || items[id] !== item) return false
        const current = tape(id)
        const canvas = current.cover.image as HTMLCanvasElement
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
        current.cover.needsUpdate = true
        loaded.add(id)
        return true
      } finally {
        image.close()
      }
    })().finally(() => {
      if (pending.get(id)?.controller === controller) pending.delete(id)
    })
    pending.set(id, { controller, promise })
    return promise
  }
  return {
    connection,
    remember,
    saveList: options.saveList ?? remember,
    accountId: options.accountId,
    accountName: options.accountName,
    restricted: options.restricted,
    branding: options.branding ?? {},
    items,
    saved,
    order: floor.order,
    floor,
    stableKey: (id: number) => items[id]?.key,
    invalidate(ids: Set<number>) {
      ids.forEach(release)
    },
    server: connection.server.name,
    label: 'All Libraries',
    tape,
    dispose() {
      const allIds = new Set([...art.keys(), ...pending.keys()])
      allIds.forEach(release)
      users.clear()
    },
    posters(ids, draw, signal) {
      if (signal.aborted) return
      // Search, inspection and nearby shelves share artwork until their last user leaves.
      const unique = [...new Set(ids)].filter((id) => items[id] !== undefined)
      if (!unique.length) return
      for (const id of unique) users.set(id, (users.get(id) ?? 0) + 1)
      const queue = unique.filter((id) => !loaded.has(id) && items[id]?.thumb)
      async function worker() {
        while (queue.length && !signal.aborted) {
          const id = queue.shift()!
          const item = items[id]
          if (!item?.thumb) continue
          const ok = await loadPoster(id, item)
          if (ok && !signal.aborted && items[id] === item) draw(id, tape(id))
        }
      }
      for (let i = 0; i < Math.min(4, queue.length); i++) void worker()
      signal.addEventListener(
        'abort',
        () => {
          for (const id of unique) {
            const count = (users.get(id) ?? 0) - 1
            if (count > 0) users.set(id, count)
            else {
              users.delete(id)
              release(id)
            }
          }
        },
        { once: true },
      )
    },
  } satisfies Collection
}
