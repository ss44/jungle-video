import { test, expect } from '@playwright/test'
import { Floor, categorySummary, fixtures, mediaLabel, spacing } from '../src/floor'
import { Layout, floorPlan } from '../src/layout'
import { resolveShopperPosition } from '../src/layout'
import type { PlexMovie } from '../src/plex'

function titles(size: number) {
  return Array.from(
    { length: size },
    (_, i) => ({ key: String(i), title: 'Same title', id: -1 }) as PlexMovie,
  )
}

for (const size of [10, 1000, 50000]) {
  test(`all ${size} titles have distinct physical locations in movie and TV libraries`, () => {
    for (const type of ['movie', 'show'] as const) {
      const floor = new Floor(type)
      const items = titles(size)
      for (let n = 0; n < size; n += 200) floor.stock(items.slice(n, n + 200))
      const locations = new Set<string>()
      for (let i = 0; i < floor.count; i++) {
        for (const item of floor.contents(i)) {
          const { aisle, shelf, x, y } = floor.locate(item.id)
          const fixture = fixtures[shelf]
          if (i !== aisle || !fixture || Math.abs(x) > 1.24 || y < 0.31 || y > 1.83)
            throw Error('Outside shelf')
          locations.add([aisle * spacing + fixture.x, fixture.z, x, y].join('/'))
        }
      }
      expect(locations.size).toBe(size)
      expect(floor.order).toHaveLength(size)
      if (size === 10) expect(floor.count).toBe(1)
    }
  })
}

test('refresh and re-entry preserve IDs and reuse only confirmed vacancies', () => {
  const slots = new Map<string, number>()
  const floor = new Floor('movie', slots)
  const items = titles(100)
  floor.stock(items)
  const location = floor.locate(items[80]!.id)
  expect(floor.stock(titles(100).reverse()).size).toBe(0)
  floor.stock([{ ...items[80]!, title: 'Updated' }])
  expect(floor.items[80]!.title).toBe('Updated')
  floor.finish(new Set(items.slice(1).map((i) => i.key)))
  const next = new Floor('movie', slots)
  next.stock([...items.slice(1).reverse(), { ...items[0]!, key: 'new' }])
  expect(next.items[0]!.key).toBe('new')
  expect(slots.get('80')).toBe(80)
  expect(next.locate(80)).not.toEqual(location)
  expect(next.order.at(-1)).toBe(0)
})

test('incremental pages, renames and removals keep shelf ranks in natural title order', () => {
  const floor = new Floor('movie')
  const items = titles(55).map((item, i) => ({ ...item, title: 'Film ' + (i + 1) }))
  floor.stock(items.slice(7).reverse())
  const id = items[48]!.id
  expect(floor.aisle(id)).toBe(0)
  floor.stock(items.slice(0, 7))
  expect(floor.contents(1)[0]!.id).toBe(id)
  expect(floor.aisle(id)).toBe(1)
  expect(floor.order.map((i) => floor.items[i]!.title)).toEqual(items.map((item) => item.title))
  floor.stock([{ ...items[48]!, title: 'alpha' }])
  expect(floor.order[0]).toBe(id)
  floor.finish(new Set(items.slice(7).map((item) => item.key)))
  expect(floor.count).toBe(1)
  expect(floor.contents(0)[1]!.title).toBe('Film 8')
})

test('generated rooms form a stable path with reciprocal exits and matching shelf labels', () => {
  const floor = new Floor('movie')
  floor.stock(titles(480))
  const layout = new Layout(() => 0.15)
  layout.extend(3)
  const start = structuredClone(layout.rooms)
  layout.extend(floor.count)
  expect(layout.rooms.slice(0, 3)).toEqual(start)
  expect(layout.rooms[2]!.z).toBeLessThan(0)
  for (const [i, room] of layout.rooms.entries()) {
    expect(layout.at(room.x, room.z)).toBe(i)
    const plan = floorPlan(layout, i, floor)
    expect(plan.racks.map((r) => r.label)).toEqual(['Shelf A', 'Shelf B', 'Shelf C'])
    expect(plan.exits).toHaveLength(i === 0 || i === floor.count - 1 ? 1 : 2)
    for (const { x, z, aisle } of plan.exits) {
      expect(Math.abs(x) + Math.abs(z)).toBe(1)
      expect(layout.at(room.x + x * spacing, room.z + z * 12)).toBe(aisle - 1)
      expect(
        floorPlan(layout, aisle - 1, floor).exits.some(
          (e) => e.aisle === i + 1 && e.x === -x && e.z === -z,
        ),
      ).toBe(true)
    }
  }
})

test('shopper obstacle resolution pushes shoppers clear of angled generated racks', () => {
  const pos = { x: 0, z: -0.38 }
  resolveShopperPosition(pos, [{ x: 0, z: -0.38, w: 3.16, d: 0.74, a: 0 }], 0.45)
  expect(Math.abs(pos.z + 0.38)).toBeGreaterThanOrEqual(0.74 / 2 + 0.44)
})

test('titles are grouped by primary category and sorted alphabetically within each category', () => {
  const floor = new Floor('movie')
  const mixed = [
    { key: '1', type: 'movie', title: 'Zorro', genre: 'Action / Adventure', id: -1 },
    { key: '2', type: 'movie', title: 'Alien', genre: 'Sci-Fi / Horror', id: -1 },
    { key: '3', type: 'movie', title: 'Die Hard', genre: 'Action', id: -1 },
    { key: '4', type: 'movie', title: 'Airplane!', genre: 'Comedy', id: -1 },
    { key: '5', type: 'movie', title: 'Blade Runner', genre: 'Sci-Fi', id: -1 },
    { key: '6', type: 'movie', title: 'Caddyshack', genre: 'Comedy', id: -1 },
  ] as PlexMovie[]
  floor.stock(mixed)
  expect(floor.order.map((id) => floor.items[id]!.title)).toEqual([
    'Die Hard',
    'Zorro',
    'Airplane!',
    'Caddyshack',
    'Alien',
    'Blade Runner',
  ])
  // Updating a title's genre moves it to the matching category in alphabetical order, keeping its ID.
  const alienId = floor.order[4]!
  floor.stock([{ ...floor.items[alienId]!, genre: 'Action / Sci-Fi' }])
  expect(floor.items[alienId]!.id).toBe(alienId)
  expect(floor.order.map((id) => floor.items[id]!.title)).toEqual([
    'Alien',
    'Die Hard',
    'Zorro',
    'Airplane!',
    'Caddyshack',
    'Blade Runner',
  ])
  const layout = new Layout(() => 0.15)
  layout.extend(1)
  const plan = floorPlan(layout, 0, floor)
  expect(plan.racks[0]!.category).toBe('Action – Sci-Fi')
  expect(categorySummary(floor.contents(0).slice(0, 3))).toBe('Action')
})

test('occupied aisle helpers label mixed aisles accurately', () => {
  expect(mediaLabel([{ type: 'movie' } as PlexMovie])).toBe('Movies')
  expect(mediaLabel([{ type: 'show' } as PlexMovie])).toBe('TV')
  expect(mediaLabel([{ type: 'movie' } as PlexMovie, { type: 'show' } as PlexMovie])).toBe('Movies & TV')
})
