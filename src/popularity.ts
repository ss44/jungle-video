import { featured } from './catalog'
import type { Collection } from './collection'
import { popularityLookup } from './discovery'
import { categories, primaryCategory } from './floor'
import { selectPopularPosters } from './layout'
import type { PlexMovie } from './plex'

// The largest wall layout has 19 slots. Keep enough candidates to preserve
// the randomized top-16 pool even for a single very large genre.
const poolLimit = 32

export function createPopularityIndex(collection: Collection) {
  const { lookup } = popularityLookup()
  const pools = new Map<string, number[]>()
  const scores = new Map<number, number>()
  function score(id: number) {
    const item = collection.items[id]
    if (!item) return -1
    if (collection.floor) return scores.get(id) ?? 0
    if (collection.discovery && 'category' in item) {
      if (item.rank !== undefined) return 10000 - item.rank
      return item.category === 'trending' ? 5000 : 1000
    }
    const idx = featured.indexOf(id)
    return idx < 0 ? 10 : 100 - idx
  }
  function add(id: number) {
    const item = collection.floor?.items[id]
    if (!item) return
    const category = primaryCategory(item)
    let pool = pools.get(category)
    if (!pool) pools.set(category, (pool = []))
    const rank = lookup(item)?.rank
    const value =
      (rank === undefined ? 0 : 10000 - rank) +
      (item.ratingScore ?? 0) * 10 +
      (item.watched ? 1 : 0) +
      (item.lastViewedAt ? 0.5 : 0)
    let i = pool.length
    while (i > 0) {
      const prev = pool[i - 1]!
      const prior = scores.get(prev)!
      if (prior > value || (prior === value && prev < id)) break
      i--
    }
    if (i >= poolLimit) return
    pool.splice(i, 0, id)
    scores.set(id, value)
    if (pool.length > poolLimit) scores.delete(pool.pop()!)
  }

  function update(changed: Set<number>) {
    if (!collection.floor) return
    // A previously selected item might have moved, disappeared or lost rank.
    // Refill from live slots only when the bounded candidate set is affected.
    for (const id of changed) {
      if (!scores.has(id)) continue
      scores.clear()
      pools.clear()
      collection.order.forEach(add)
      return
    }
    changed.forEach(add)
  }
  if (collection.floor) collection.order.forEach(add)

  return {
    update,
    forAisle(items: PlexMovie[], count: number) {
      const source = categories(items).flatMap((cat) => pools.get(cat) ?? [])
      return selectPopularPosters(source, score, count)
    },
    forSection(sectionIds: number[], count: number) {
      const valid = (id: number) => collection.items[id] !== undefined
      return selectPopularPosters(
        sectionIds.filter(valid),
        score,
        count,
        Math.random,
        collection.order.filter(valid),
      )
    },
  }
}
