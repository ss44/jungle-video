import {
  depth,
  fixtures,
  spacing,
  alphabetical,
  categorySummary,
  range,
  shelfNames,
  type Floor,
} from './floor'
import type { Collection } from './collection'
import { catalog } from './catalog'

export type Pose = { x: number; z: number; angle: number }
export const themes = [
  { ink: '#142451', accent: '#ffbf39' },
  { ink: '#0c3947', accent: '#5ce7bd' },
  { ink: '#341f55', accent: '#ff83bc' },
  { ink: '#233566', accent: '#86caff' },
] as const

export type DemoSection = { label: string; ids: number[]; x: number; z: number; angle: number }

export function demoSections(collection?: Collection, random = Math.random): DemoSection[] {
  let raw: { label: string; ids: number[] }[]
  if (collection?.discovery) {
    const comingSoonIds = collection.order.filter((id) => {
      const item = collection.items[id]
      return item && 'category' in item && item.category === 'coming-soon'
    })
    const trendingIds = collection.order.filter((id) => {
      const item = collection.items[id]
      return item && 'category' in item && item.category === 'trending'
    })
    const showIds = trendingIds.filter((id) => {
      const item = collection.items[id]
      return item && 'mediaType' in item && item.mediaType === 'show'
    })
    const movieIds = trendingIds.filter((id) => {
      const item = collection.items[id]
      return item && 'mediaType' in item && item.mediaType === 'movie'
    })
    const byGenre = (pattern: RegExp) =>
      collection.order.filter((id) => pattern.test(collection.items[id]?.genre ?? ''))
    const fallback = collection.order.length ? collection.order : [0]
    raw = [
      { label: 'Coming Soon', ids: comingSoonIds.length ? comingSoonIds : [...fallback] },
      { label: 'Trending TV', ids: showIds.length ? showIds : [...fallback] },
      {
        label: 'Sci-Fi & Horror',
        ids: byGenre(/sci-fi|horror|thriller/i).length
          ? byGenre(/sci-fi|horror|thriller/i)
          : [...fallback],
      },
      { label: 'Trending Movies', ids: movieIds.length ? movieIds : [...fallback] },
      {
        label: 'Adventure',
        ids: byGenre(/adventure|action|fantasy/i).length
          ? byGenre(/adventure|action|fantasy/i)
          : [...fallback],
      },
      {
        label: 'Drama & Comedy',
        ids: byGenre(/drama|comedy|family/i).length ? byGenre(/drama|comedy|family/i) : [...fallback],
      },
    ]
  } else {
    raw = [
      { label: 'Action', ids: [6, 9, 0, 1] },
      { label: 'Comedy', ids: [10, 3, 5] },
      { label: 'Sci-Fi', ids: [2, 11, 9] },
      { label: 'Horror', ids: [4, 8, 1] },
      { label: 'Adventure', ids: [1, 5, 11, 6] },
      { label: 'Drama', ids: [7, 0, 3] },
    ]
  }
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[raw[i], raw[j]] = [raw[j]!, raw[i]!]
  }
  const items = collection?.items ?? catalog
  return raw.map(({ label, ids }, i) => {
    const sorted = [...ids].sort((a, b) => alphabetical(items[a]?.title ?? '', items[b]?.title ?? ''))
    const side = i % 2 ? 1 : -1
    if (i >= 4) return { label, ids: sorted, x: side * 2.7, z: -5.9, angle: 0 }
    const angle = -side * (Math.PI / 2 - random() * 0.19)
    return { label, ids: sorted, x: side * (4.32 + random() * 0.55), z: i < 2 ? -1.26 : 4.05, angle }
  })
}

export type Room = { x: number; z: number; racks: Pose[]; theme: number }

// Grow only into a fresh column or along one vertical run. Every new aisle
// has a walkable predecessor and never overlaps an already stocked room.
export class Layout {
  readonly rooms: Room[] = []
  private cells = new Map<string, number>()
  constructor(private random = Math.random) {}

  extend(count: number) {
    while (this.rooms.length < count) {
      const previous = this.rooms.at(-1)
      let x = previous?.x ?? 0,
        z = previous?.z ?? 0
      if (previous) {
        const vertical = this.rooms.at(-2)?.x === x
        if (!vertical && this.rooms.length > 1 && this.random() < 0.62)
          z += this.random() < 0.5 ? -depth : depth
        else x += spacing
      }
      const racks = fixtures.map((rack, i) =>
        i === 0
          ? { ...rack }
          : {
              ...rack,
              z: -2.65 + this.random() * 3.7,
              angle: rack.angle + (this.random() - 0.5) * 0.32,
            },
      )
      if (this.random() < 0.5) [racks[1], racks[2]] = [racks[2]!, racks[1]!]
      const theme = previous
        ? (previous.theme + 1 + Math.floor(this.random() * (themes.length - 1))) % themes.length
        : Math.floor(this.random() * themes.length)
      this.cells.set(this.cell(x, z), this.rooms.length)
      this.rooms.push({ x, z, racks, theme })
    }
  }

  private cell(x: number, z: number) {
    return Math.round(x / spacing) + '/' + Math.round(z / depth)
  }

  at(x: number, z: number) {
    return this.cells.get(this.cell(x, z))
  }
}

export type Destination = Pose & {
  label: string
  code: string
  category: string
  detail: string
}
export type Plan = {
  title: string
  theme: number
  demo: boolean
  racks: Destination[]
  exits: { x: number; z: number; aisle: number }[]
}

export function floorPlan(
  layout: Layout,
  index: number,
  floor?: Floor,
  sections: DemoSection[] = [],
  centerLabel = 'New Releases',
): Plan {
  const currentRoom = layout.rooms[index] ?? layout.rooms[0]!
  const { x, z, theme, racks } = currentRoom
  if (!floor)
    return {
      title: 'Store guide',
      theme,
      demo: true,
      exits: [],
      racks: [{ ...fixtures[0]!, label: centerLabel }, ...sections].map((rack, i) => ({
        x: rack.x,
        z: rack.z,
        angle: rack.angle,
        code: String(i + 1),
        category: rack.label,
        detail: '',
        label: rack.label,
      })),
    }
  const items = floor.contents(index)
  const destinations: Destination[] = []
  racks.forEach((rack, i) => {
    const cases = items.filter((item) => floor.locate(item.id).shelf === i)
    if (!cases.length) return
    const name = shelfNames[i] ?? `Shelf ${String.fromCharCode(65 + i)}`
    destinations.push({
      ...rack,
      code: name.at(-1) ?? String(i + 1),
      label: name,
      category: categorySummary(cases),
      detail: range(cases),
    })
  })
  const exits = [index - 1, index + 1]
    .filter((i) => i >= 0 && i < floor.count && layout.rooms[i] !== undefined)
    .map((i) => ({
      x: Math.sign(layout.rooms[i]!.x - x),
      z: Math.sign(layout.rooms[i]!.z - z),
      aisle: i + 1,
    }))
  return { title: 'Aisle ' + (index + 1), theme, demo: false, racks: destinations, exits }
}

export type ShopperObstacle = { x: number; z: number; w: number; d: number; a: number }

export function resolveShopperPosition(
  pos: { x: number; z: number },
  obstacles: ShopperObstacle[],
  margin = 0.45,
) {
  for (const { x, z, w, d, a } of obstacles) {
    const cos = Math.cos(-a)
    const sin = Math.sin(-a)
    const dx = pos.x - x
    const dz = pos.z - z
    let lx = dx * cos - dz * sin
    let lz = dx * sin + dz * cos
    const ddx = w / 2 + margin - Math.abs(lx)
    const ddz = d / 2 + margin - Math.abs(lz)
    if (ddx <= 0 || ddz <= 0) continue
    if (ddx < ddz) lx += (lx < 0 ? -1 : 1) * ddx
    else lz += (lz < 0 ? -1 : 1) * ddz
    const wcos = Math.cos(a)
    const wsin = Math.sin(a)
    pos.x = x + lx * wcos - lz * wsin
    pos.z = z + lx * wsin + lz * wcos
  }
}
