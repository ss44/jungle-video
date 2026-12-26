import type { PlexMovie, Section } from './plex'

export const spacing = 9.6
export const columns = 6
export const endCap = 2 * columns
export const caseStep = 0.492
export const rowHeight = 0.751
export const baseRowY = 0.317
export const plankBaseY = 0.314
export const shelfNames = ['End cap', 'Left', 'Right']
export const fixtures = [
  { x: 0, z: -0.38, angle: 0 },
  { x: -3.85, z: -2.25, angle: Math.PI / 2 },
  { x: 3.85, z: -2.25, angle: -Math.PI / 2 },
]

export function mediaLabel(items: PlexMovie[]) {
  let hasMovie = false
  let hasShow = false
  for (const item of items) {
    if (item.type === 'show') hasShow = true
    else hasMovie = true
    if (hasMovie && hasShow) return 'Movies & TV'
  }
  return hasShow ? 'TV' : 'Movies'
}

export function genre(items: PlexMovie[]) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const name = item.genre.split(' / ')[0] ?? ''
    if (!name) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

// A slot is also the item ID. Vacancies never renumber the surrounding cases.
// Only the key-to-slot map survives switching libraries in this tab.
export class Floor {
  readonly sideRows: number
  readonly width: number
  readonly items: PlexMovie[] = []
  readonly order: number[] = []
  readonly revisions: number[] = []
  private free: number[] = []
  private next = 0

  constructor(
    type: Section['type'],
    private slots = new Map<string, number>(),
  ) {
    this.sideRows = type === 'show' ? 2 : 3
    this.width = endCap + 2 * this.sideRows * columns
    this.vacancies()
  }

  private vacancies() {
    const used = new Set(this.slots.values())
    this.free = []
    while (this.next && !used.has(this.next - 1)) this.next--
    for (const id of used) this.next = Math.max(this.next, id + 1)
    for (let id = this.next - 1; id >= 0; id--) if (!used.has(id)) this.free.push(id)
  }

  get count() {
    return Math.ceil(this.items.length / this.width)
  }

  aisle(id: number) {
    return Math.floor(id / this.width)
  }

  contents(index: number) {
    return this.items.slice(index * this.width, (index + 1) * this.width).filter(Boolean)
  }

  firstOccupied() {
    for (let i = 0; i < this.count; i++) if (this.contents(i).length) return i
    return 0
  }

  stepOccupied(from: number, direction: -1 | 1): number | undefined {
    for (let i = from + direction; i >= 0 && i < this.count; i += direction) {
      if (this.contents(i).length) return i
    }
    return undefined
  }

  locate(id: number) {
    const index = id % this.width
    const shelf = index < endCap ? 0 : 1 + Math.floor((index - endCap) / (this.sideRows * columns))
    const row = Math.floor((shelf ? (index - endCap) % (this.sideRows * columns) : index) / columns)
    const x = ((index % columns) - 2.5) * caseStep
    const y = baseRowY + ((shelf ? this.sideRows : 2) - row - 1) * rowHeight
    return { aisle: this.aisle(id), shelf, row, x, y }
  }

  private touch(id: number) {
    const index = this.aisle(id)
    this.revisions[index] = (this.revisions[index] ?? 0) + 1
  }

  stock(rows: PlexMovie[]) {
    const changed = new Set<number>()
    for (const item of rows) {
      const id = this.slots.get(item.key) ?? this.free.pop() ?? this.next++
      this.slots.set(item.key, id)
      item.id = id
      const old = this.items[id]
      if (old && (Object.keys(item) as (keyof PlexMovie)[]).every((k) => item[k] === old[k])) continue
      if (!old) this.order.push(id)
      this.items[id] = item
      changed.add(id)
      this.touch(id)
    }
    return changed
  }

  // Only a complete scan establishes that a tape was removed.
  finish(seen: Set<string>) {
    const removed = new Set<number>()
    for (const [key, id] of this.slots) {
      if (seen.has(key)) continue
      this.slots.delete(key)
      delete this.items[id]
      removed.add(id)
      this.touch(id)
    }
    if (removed.size) {
      this.vacancies()
      this.items.length = this.next
      let n = 0
      for (const id of this.order) if (!removed.has(id)) this.order[n++] = id
      this.order.length = n
    }
    return removed
  }
}
