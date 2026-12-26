import type { PlexMovie, Section } from './plex'

export const spacing = 12
export const depth = 12
export const demoSize = 17.6
export const rackSize = { width: 3.16, depth: 0.74, headerDepth: 0.83 }
export const sectionSize = { width: 4.34, depth: 0.91, headerDepth: 0.98 }
export const returnsDesk = { x: 0, z: 6.26, width: 5, depth: 1.3 }
export const crossingZ = 3.35
export const laneX = 2.5
export const columns = 6
export const endCap = 2 * columns
export const caseStep = 0.492
export const rowHeight = 0.751
export const baseRowY = 0.317
export const plankBaseY = 0.314
export const fixtures = [
  { x: 0, z: -0.38, angle: 0 },
  { x: -3.85, z: -2.25, angle: Math.PI / 2 },
  { x: 3.85, z: -2.25, angle: -Math.PI / 2 },
] as const

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const alphabetical = collator.compare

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

export function primaryCategory(item: Pick<PlexMovie, 'genre' | 'type'>) {
  const first = item.genre?.split(' / ')[0]?.trim()
  if (first) return first
  return item.type === 'show' ? 'TV' : 'Movie'
}

export function categories(items: PlexMovie[]) {
  const list: string[] = []
  const seen = new Set<string>()
  for (const item of items) {
    const cat = primaryCategory(item)
    if (cat && !seen.has(cat)) {
      seen.add(cat)
      list.push(cat)
    }
  }
  return list
}

export function categorySummary(items: PlexMovie[]) {
  const list = categories(items)
  if (!list.length) return ''
  if (list.length === 1) return list[0]!
  if (list.length === 2) return list[0]! + ' / ' + list[1]!
  return list[0]! + ' – ' + list.at(-1)!
}

export function genre(items: PlexMovie[]) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const name = item.genre?.split(' / ')[0]?.trim() ?? ''
    if (!name) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

export function range(items: { title: string }[]) {
  const head = items[0]
  const tail = items.at(-1)
  if (!head || !tail) return ''
  const first = head.title.trim().toUpperCase()
  const last = tail.title.trim().toUpperCase()
  const shorten = (title: string) => Array.from(title).slice(0, 12).join('').trim()
  if (first === last) return shorten(first)
  if (shorten(first) === shorten(last)) {
    let i = 0
    while (i < first.length && i < last.length && first[i] === last[i]) i++
    const start = Math.max(0, i - 4)
    return '…' + shorten(first.slice(start)) + ' – …' + shorten(last.slice(start))
  }
  return shorten(first) + ' – ' + shorten(last)
}

export type CategoryDestination = {
  name: string
  count: number
  firstId: number
  aisle: number
  shelf: number
}

export function categoryDestinations(floor: Floor): CategoryDestination[] {
  const byCategory = new Map<string, { count: number; firstId: number }>()
  for (const id of floor.order) {
    const item = floor.items[id]
    if (!item) continue
    const name = primaryCategory(item)
    const entry = byCategory.get(name)
    if (entry) entry.count++
    else byCategory.set(name, { count: 1, firstId: item.id })
  }
  const list: CategoryDestination[] = []
  for (const [name, { count, firstId }] of byCategory) {
    const { aisle, shelf } = floor.locate(firstId)
    list.push({ name, count, firstId, aisle, shelf })
  }
  return list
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
    const rank = this.ranks[id]
    return rank === undefined ? 0 : Math.floor(rank / this.width)
  }

  contents(index: number) {
    const out: PlexMovie[] = []
    const slice = this.order.slice(index * this.width, (index + 1) * this.width)
    for (const id of slice) {
      const item = this.items[id]
      if (item) out.push(item)
    }
    return out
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
    const rank = this.ranks[id] ?? 0
    const index = rank % this.width
    const shelf = index < endCap ? 0 : 1 + Math.floor((index - endCap) / (this.sideRows * columns))
    const row = Math.floor((shelf ? (index - endCap) % (this.sideRows * columns) : index) / columns)
    const x = ((index % columns) - 2.5) * caseStep
    const y = baseRowY + ((shelf ? this.sideRows : 2) - row - 1) * rowHeight
    return { aisle: this.aisle(id), shelf, row, x, y }
  }

  private compare = (a: number, b: number) => {
    const x = this.items[a]
    const y = this.items[b]
    if (!x || !y) return a - b
    return (
      alphabetical(primaryCategory(x), primaryCategory(y)) ||
      alphabetical(x.title, y.title) ||
      alphabetical(x.year ?? '', y.year ?? '') ||
      alphabetical(x.key, y.key) ||
      a - b
    )
  }

  private reindex(start: number) {
    for (let i = start; i < this.order.length; i++) {
      const id = this.order[i]
      if (id !== undefined) this.ranks[id] = i
    }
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
      else if (
        primaryCategory(old) !== primaryCategory(item) ||
        old.title !== item.title ||
        old.year !== item.year ||
        old.edition !== item.edition
      )
        resort = true
      else if (this.ranks[id] !== undefined) {
        const idx = this.aisle(id)
        this.revisions[idx] = (this.revisions[idx] ?? 0) + 1
      }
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
        const prev = end ? this.order[end - 1] : undefined
        this.order[index] =
          prev !== undefined && this.compare(prev, last) > 0 ? this.order[--end]! : additions.pop()!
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

export type GenreSpot = { genre: string; aisle: number; shelf: number }

export function randomGenreSpot(floor: Floor, random = Math.random): GenreSpot | undefined {
  const byGenre = new Map<string, { aisle: number; shelf: number }[]>()
  const seenSpot = new Set<string>()
  for (const id of floor.order) {
    const item = floor.items[id]
    if (!item) continue
    const cat = primaryCategory(item)
    const { aisle, shelf } = floor.locate(id)
    const key = cat + ':' + aisle + ':' + shelf
    if (seenSpot.has(key)) continue
    seenSpot.add(key)
    let spots = byGenre.get(cat)
    if (!spots) {
      spots = []
      byGenre.set(cat, spots)
    }
    spots.push({ aisle, shelf })
  }
  const genreNames = [...byGenre.keys()]
  if (!genreNames.length) return undefined
  if (genreNames.length === 1) {
    const only = genreNames[0]!
    const first = byGenre.get(only)![0]!
    return { genre: only, aisle: first.aisle, shelf: first.shelf }
  }
  const chosenGenre = genreNames[Math.floor(random() * genreNames.length)]!
  const spots = byGenre.get(chosenGenre)!
  const spot = spots[Math.floor(random() * spots.length)]!
  return { genre: chosenGenre, aisle: spot.aisle, shelf: spot.shelf }
}

export function findGenreSpot(floor: Floor, targetGenre: string): GenreSpot | undefined {
  for (const id of floor.order) {
    const item = floor.items[id]
    if (!item || primaryCategory(item) !== targetGenre) continue
    const { aisle, shelf } = floor.locate(id)
    return { genre: targetGenre, aisle, shelf }
  }
  return undefined
}
