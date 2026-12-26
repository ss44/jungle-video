import { depth, fixtures, spacing, alphabetical, range, shelfNames, type Floor } from './floor'
import { catalog } from './catalog'

export type Pose = { x: number; z: number; angle: number }
export const themes = [
  { ink: '#142451', accent: '#ffbf39' },
  { ink: '#0c3947', accent: '#5ce7bd' },
  { ink: '#341f55', accent: '#ff83bc' },
  { ink: '#233566', accent: '#86caff' },
]

export function demoSections(random = Math.random) {
  const sections = [
    { label: 'Action', ids: [6, 9, 0, 1] },
    { label: 'Comedy', ids: [10, 3, 5] },
    { label: 'Sci-Fi', ids: [2, 11, 9] },
    { label: 'Horror', ids: [4, 8, 1] },
    { label: 'Adventure', ids: [1, 5, 11, 6] },
    { label: 'Drama', ids: [7, 0, 3] },
  ]
  for (let i = sections.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[sections[i], sections[j]] = [sections[j], sections[i]]
  }
  return sections.map(({ label, ids }, i) => {
    ids.sort((a, b) => alphabetical(catalog[a].title, catalog[b].title))
    const side = i % 2 ? 1 : -1
    if (i >= 4) return { label, ids, x: side * 2.7, z: -5.9, angle: 0 }
    const angle = -side * (Math.PI / 2 - random() * 0.19)
    return { label, ids, x: side * (4.32 + random() * 0.55), z: i < 2 ? -1.26 : 4.05, angle }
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
          ? rack
          : {
              ...rack,
              z: -2.65 + this.random() * 3.7,
              angle: rack.angle + (this.random() - 0.5) * 0.32,
            },
      )
      if (this.random() < 0.5) [racks[1], racks[2]] = [racks[2], racks[1]]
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

export type Destination = Pose & { label: string; code: string; detail: string }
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
  sections: ReturnType<typeof demoSections> = [],
): Plan {
  const { x, z, theme, racks } = layout.rooms[index]
  if (!floor)
    return {
      title: 'Store guide',
      theme,
      demo: true,
      exits: [],
      racks: [{ ...fixtures[0], label: 'New Releases' }, ...sections].map((rack, i) => ({
        ...rack,
        code: String(i + 1),
        detail: '',
        label: rack.label,
      })),
    }
  const items = floor.contents(index)
  const destinations: Destination[] = []
  racks.forEach((rack, i) => {
    const cases = items.filter((item) => floor.locate(item.id).shelf === i)
    if (!cases.length) return
    destinations.push({
      ...rack,
      code: shelfNames[i].at(-1)!,
      label: shelfNames[i],
      detail: range(cases),
    })
  })
  const exits = [index - 1, index + 1]
    .filter((i) => i >= 0 && i < floor.count)
    .map((i) => ({
      x: Math.sign(layout.rooms[i].x - x),
      z: Math.sign(layout.rooms[i].z - z),
      aisle: i + 1,
    }))
  return { title: 'Aisle ' + (index + 1), theme, demo: false, racks: destinations, exits }
}
