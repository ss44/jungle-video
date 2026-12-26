import type { PlexMovie, Section } from './plex'

export const spacing = 9.6
export const depth = 12
export const columns = 6
export const endCap = 2 * columns
export const shelfNames = ['Shelf A', 'Shelf B', 'Shelf C']
export const fixtures = [
  { x: 0, z: -0.38, angle: 0 },
  { x: -3.85, z: -2.25, angle: Math.PI / 2 },
  { x: 3.85, z: -2.25, angle: -Math.PI / 2 },
]

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const alphabetical = collator.compare

export function genre(items: PlexMovie[]) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const name = item.genre.split(' / ')[0]
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

export function range(items: { title: string }[]) {
  const first = items[0].title.trim().toUpperCase()
  const last = items.at(-1)!.title.trim().toUpperCase()
  const shorten = (title: string) => Array.from(title).slice(0, 12).join('').trim()
  if (first === last) return shorten(first)
  if (shorten(first) === shorten(last)) {
    let i = 0
    while (first[i] === last[i]) i++
    const start = Math.max(0, i - 4)
    return '…' + shorten(first.slice(start)) + ' – …' + shorten(last.slice(start))
  }
  return shorten(first) + ' – ' + shorten(last)
}

// Item IDs stay stable for posters, saved tapes and open cases. Only ranks
// change when another library contributes earlier titles to the same store.
export class Floor {
  readonly sideRows: number
  readonly width: number
  readonly items: PlexMovie[] = []
  readonly order: number[] = []
  readonly revisions: number[] = []
  private ranks: number[] = []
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
    return Math.ceil(this.order.length / this.width)
  }

  aisle(id: number) {
    return Math.floor(this.ranks[id] / this.width)
  }

  contents(index: number) {
    return this.order.slice(index * this.width, (index + 1) * this.width).map((id) => this.items[id])
  }

  locate(id: number) {
    const index = this.ranks[id] % this.width
    const shelf = index < endCap ? 0 : 1 + Math.floor((index - endCap) / (this.sideRows * columns))
    const row = Math.floor((shelf ? (index - endCap) % (this.sideRows * columns) : index) / columns)
    const x = ((index % columns) - 2.5) * 0.492
    const y = 0.317 + ((shelf ? this.sideRows : 2) - row - 1) * 0.751
    return { aisle: this.aisle(id), shelf, row, x, y }
  }

  private compare = (a: number, b: number) => {
    const x = this.items[a],
      y = this.items[b]
    return (
      alphabetical(x.title, y.title) ||
      alphabetical(x.year ?? '', y.year ?? '') ||
      alphabetical(x.key, y.key) ||
      a - b
    )
  }

  private reindex(start: number) {
    for (let i = start; i < this.order.length; i++) this.ranks[this.order[i]] = i
    this.revisions.length = this.count
    for (let i = Math.floor(start / this.width); i < this.count; i++)
      this.revisions[i] = (this.revisions[i] ?? 0) + 1
  }

  stock(rows: PlexMovie[]) {
    const changed = new Set<number>()
    const additions: number[] = []
    let resort = false
    for (const item of rows) {
      const id = this.slots.get(item.key) ?? this.free.pop() ?? this.next++
      this.slots.set(item.key, id)
      item.id = id
      const old = this.items[id]
      if (old && (Object.keys(item) as (keyof PlexMovie)[]).every((k) => item[k] === old[k])) continue
      if (!old) additions.push(id)
      else if (old.title !== item.title || old.year !== item.year) resort = true
      else if (this.ranks[id] !== undefined) this.revisions[this.aisle(id)]++
      this.items[id] = item
      changed.add(id)
    }
    if (resort) {
      for (const id of additions) this.order.push(id)
      this.order.sort(this.compare)
      this.reindex(0)
    } else if (additions.length) {
      // Merge each page from the end. Already ordered pages only touch new slots.
      additions.sort(this.compare)
      let end = this.order.length
      while (additions.length) {
        const last = additions.at(-1)!
        const index = end + additions.length - 1
        this.order[index] =
          end && this.compare(this.order[end - 1], last) > 0 ? this.order[--end] : additions.pop()!
      }
      this.reindex(end)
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
      delete this.ranks[id]
      removed.add(id)
    }
    if (removed.size) {
      this.vacancies()
      this.items.length = this.next
      let n = 0
      for (const id of this.order) if (!removed.has(id)) this.order[n++] = id
      this.order.length = n
      this.reindex(0)
    }
    return removed
  }
}
