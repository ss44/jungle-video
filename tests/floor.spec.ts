import { test, expect } from '@playwright/test'
import { Floor, fixtures, mediaLabel, spacing } from '../src/floor'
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

test('refresh and re-entry preserve slots and reuse only confirmed vacancies', () => {
  const slots = new Map<string, number>()
  const floor = new Floor('movie', slots)
  const items = titles(100)
  floor.stock(items)
  const location = floor.locate(items[80].id)
  expect(floor.stock(titles(100).reverse()).size).toBe(0)
  floor.stock([{ ...items[80], title: 'Updated' }])
  expect(floor.items[80].title).toBe('Updated')
  floor.finish(new Set(items.slice(1).map((i) => i.key)))
  const next = new Floor('movie', slots)
  next.stock([...items.slice(1).reverse(), { ...items[0], key: 'new' }])
  expect(next.items[0].key).toBe('new')
  expect(next.locate(slots.get('80')!)).toEqual(location)
})

test('occupied aisle helpers skip vacated aisles and label mixed aisles accurately', () => {
  const floor = new Floor('movie')
  const items = titles(60)
  floor.stock(items)
  // Vacate every item in Aisle 0 (0..47), leaving only Aisle 1 (48..59).
  floor.finish(new Set(items.slice(48).map((i) => i.key)))
  expect(floor.contents(0)).toHaveLength(0)
  expect(floor.firstOccupied()).toBe(1)
  expect(floor.stepOccupied(1, -1)).toBeUndefined()
  expect(floor.stepOccupied(0, 1)).toBe(1)
  expect(mediaLabel([{ type: 'movie' } as PlexMovie])).toBe('Movies')
  expect(mediaLabel([{ type: 'show' } as PlexMovie])).toBe('TV')
  expect(mediaLabel([{ type: 'movie' } as PlexMovie, { type: 'show' } as PlexMovie])).toBe('Movies & TV')
})
