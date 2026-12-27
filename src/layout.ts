import {
  demoSize,
  depth,
  fixtures,
  rackSize,
  sectionSize,
  spacing,
  alphabetical,
  categorySummary,
  range,
  type Floor,
} from './floor'
import type { Collection } from './collection'
import { catalog } from './catalog'

export type Pose = { x: number; z: number; angle: number }
export type FloorplanStyle = 'gallery' | 'island' | 'alcove' | 'corridor' | 'courtyard'
export type DemoFloorplanStyle = 'classic' | 'alcoves' | 'gondola'

export const themes = [
  { ink: '#142451', accent: '#ffbf39' },
  { ink: '#0c3947', accent: '#5ce7bd' },
  { ink: '#341f55', accent: '#ff83bc' },
  { ink: '#233566', accent: '#86caff' },
] as const

export type DemoSection = { label: string; ids: number[]; x: number; z: number; angle: number }
export type DemoLayout = { style: DemoFloorplanStyle; sections: DemoSection[] }

const halfPi = Math.PI / 2

// Reuse the same bays across styles. Only paired shelves touch, with their
// headers meeting over a closed back and end panels spanning the join.
const demoSides = [
  { x: -6.4, z: -2, angle: halfPi },
  { x: 6.4, z: -2, angle: -halfPi },
] as const
const demoRear = [
  { x: -3.2, z: -6.4, angle: 0 },
  { x: 3.2, z: -6.4, angle: 0 },
] as const
const demoFront = [
  { x: -4.6, z: 3.45, angle: Math.PI },
  { x: 4.6, z: 3.45, angle: Math.PI },
] as const
const gondola = { x: -4.1, z: 1, angle: halfPi }

export const demoFloorplans: Record<DemoFloorplanStyle, readonly Pose[]> = {
  classic: [...demoSides, { ...demoSides[0], z: 4.4 }, { ...demoSides[1], z: 4.4 }, ...demoRear],
  alcoves: [...demoSides, ...demoFront, ...demoRear],
  gondola: [
    gondola,
    { ...gondola, x: gondola.x - sectionSize.headerDepth, angle: -halfPi },
    demoSides[1],
    demoFront[1],
    ...demoRear,
  ],
}

const [showcase, left, right] = fixtures
const rear = { x: 0, z: -3.85, angle: 0 }
const reverse = { ...showcase, z: showcase.z - rackSize.headerDepth, angle: Math.PI }

// Keep both crossing lanes clear regardless of where the store turns next.
export const plexFloorplans: Record<FloorplanStyle, readonly [Pose, Pose, Pose]> = {
  gallery: fixtures,
  island: [showcase, reverse, right],
  alcove: [showcase, rear, left],
  corridor: [showcase, rear, right],
  courtyard: [showcase, reverse, left],
}

export function aislePillars(style: Plan['style'], rackCount: number) {
  const pillar = (x: number, z: number) => ({ x, z, width: 0.32, depth: 0.32 })
  if (style === 'alcove') return [pillar(right.x, rear.z)]
  if ((style === 'island' || style === 'courtyard') && rackCount >= 2) {
    const x = style === 'island' ? left.x : right.x
    return [pillar(x, rear.z), pillar(x, 1.6)]
  }
  return []
}

const demoStyles: readonly DemoFloorplanStyle[] = ['classic', 'alcoves', 'gondola']
const plexStyles: readonly FloorplanStyle[] = ['gallery', 'island', 'alcove', 'corridor', 'courtyard']

export function isOrthogonalAngle(angle: number) {
  const turns = Math.round(angle / halfPi)
  return Math.abs(angle - turns * halfPi) < 1e-6
}

export function selectPopularPosters(
  candidates: number[],
  score: (id: number) => number,
  count: number,
  random = Math.random,
  fallback: number[] = [],
): number[] {
  if (count <= 0) return []
  const pickPool = (source: number[], exclude: Set<number>, need: number) => {
    const unique: number[] = []
    const seen = new Set(exclude)
    for (const id of source) {
      if (seen.has(id)) continue
      seen.add(id)
      unique.push(id)
    }
    if (!unique.length) return []
    unique.sort((a, b) => score(b) - score(a) || a - b)
    const poolSize = Math.min(
      unique.length,
      Math.max(need, Math.min(16, Math.ceil(unique.length * 0.6))),
    )
    const pool = unique.slice(0, poolSize)
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
    }
    return pool.slice(0, need)
  }
  const chosen = pickPool(candidates, new Set(), count)
  if (chosen.length < count && fallback.length) {
    const extra = pickPool(fallback, new Set(chosen), count - chosen.length)
    chosen.push(...extra)
    for (let i = chosen.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[chosen[i], chosen[j]] = [chosen[j]!, chosen[i]!]
    }
  }
  return chosen
}

export function demoLayout(collection?: Collection, random = Math.random): DemoLayout {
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
  const style = demoStyles[Math.floor(random() * demoStyles.length)]!
  const poses = demoFloorplans[style]
  const items = collection?.items ?? catalog
  const sections = raw.map(({ label, ids }, i) => {
    const sorted = [...ids].sort((a, b) => alphabetical(items[a]?.title ?? '', items[b]?.title ?? ''))
    const pose = poses[i]!
    return { label, ids: sorted, x: pose.x, z: pose.z, angle: pose.angle }
  })
  return { style, sections }
}

export function demoSections(collection?: Collection, random = Math.random): DemoSection[] {
  return demoLayout(collection, random).sections
}

export type Room = { x: number; z: number; racks: Pose[]; theme: number; style: FloorplanStyle }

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
      // Keep Aisle 1 (index 0) anchored on the center showcase shelf; vary subsequent
      // rooms across distinct orthogonal floorplans without repeating back-to-back.
      let style: FloorplanStyle = 'gallery'
      if (previous) {
        const options = plexStyles.filter((s) => s !== previous.style)
        style = options[Math.floor(this.random() * options.length)]!
      }
      const racks = plexFloorplans[style].map((rack) => ({ ...rack }))
      const theme = previous
        ? (previous.theme + 1 + Math.floor(this.random() * (themes.length - 1))) % themes.length
        : Math.floor(this.random() * themes.length)
      this.cells.set(this.cell(x, z), this.rooms.length)
      this.rooms.push({ x, z, racks, theme, style })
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
  style: FloorplanStyle | DemoFloorplanStyle
  racks: Destination[]
  exits: { x: number; z: number; aisle: number }[]
}

export const popcornStationSize = { width: 1.14, depth: 0.82 }

export function popcornStations({ demo, exits }: Pick<Plan, 'demo' | 'exits'>): Pose[] {
  const setback = popcornStationSize.depth / 2 + 0.12
  if (demo) {
    const wall = demoSize / 2 - setback
    return [
      { x: 4.65, z: wall, angle: Math.PI },
      { x: 0, z: -wall, angle: 0 },
    ]
  }
  // Use a solid wall and leave the positive-Z crossing lane clear at bends.
  const sideWall = spacing / 2 - setback
  for (const side of [1, -1]) {
    if (!exits.some(({ x }) => x === side)) {
      return [{ x: side * sideWall, z: depth / 2 - 1.18, angle: -side * halfPi }]
    }
  }
  return [{ x: spacing / 2 - 1.18, z: depth / 2 - setback, angle: Math.PI }]
}

export function floorPlan(
  layout: Layout,
  index: number,
  floor?: Floor,
  sections: DemoSection[] = [],
  centerLabel = 'New Releases',
  demoStyle: DemoFloorplanStyle = 'classic',
): Plan {
  const currentRoom = layout.rooms[index] ?? layout.rooms[0]!
  const { x, z, theme, racks, style } = currentRoom
  if (!floor)
    return {
      title: 'Store guide',
      theme,
      demo: true,
      style: demoStyle,
      exits: [],
      racks: [{ ...showcase, label: centerLabel }, ...sections].map((rack, i) => ({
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
    const category = categorySummary(cases)
    const detail = range(cases)
    destinations.push({
      ...rack,
      code: String(i + 1),
      label: category || detail || 'Aisle ' + (index + 1),
      category,
      detail,
    })
  })
  const exits = [index - 1, index + 1]
    .filter((i) => i >= 0 && i < floor.count && layout.rooms[i] !== undefined)
    .map((i) => ({
      x: Math.sign(layout.rooms[i]!.x - x),
      z: Math.sign(layout.rooms[i]!.z - z),
      aisle: i + 1,
    }))
  return { title: 'Aisle ' + (index + 1), theme, demo: false, style, racks: destinations, exits }
}

export type ShopperObstacle = { x: number; z: number; w: number; d: number; a: number }

export function resolveShopperPosition(
  pos: { x: number; z: number },
  obstacles: ShopperObstacle[],
  margin = 0.45,
) {
  let collided = false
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
    collided = true
    if (ddx < ddz) lx += (lx < 0 ? -1 : 1) * ddx
    else lz += (lz < 0 ? -1 : 1) * ddz
    const wcos = Math.cos(a)
    const wsin = Math.sin(a)
    pos.x = x + lx * wcos - lz * wsin
    pos.z = z + lx * wsin + lz * wcos
  }
  return collided
}
