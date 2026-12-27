import { test, expect } from '@playwright/test'
import * as T from 'three'
import { dressClerk } from '../src/clerk'
import { hasPairedBack, stockConcessionSlot } from '../src/concessions'
import {
  Floor,
  categoryDestinations,
  categorySummary,
  findGenreSpot,
  fixtures,
  mediaLabel,
  randomGenreSpot,
  spacing,
} from '../src/floor'
import {
  Layout,
  demoFloorplans,
  demoLayout,
  floorPlan,
  isOrthogonalAngle,
  plexFloorplans,
  resolveShopperPosition,
  selectPopularPosters,
} from '../src/layout'
import type { PlexMovie } from '../src/plex'
import { routes, shoppers } from '../src/shoppers'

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
    expect(plan.racks.map((r) => r.code)).toEqual(['1', '2', '3'])
    for (const rack of plan.racks) expect(rack.label).not.toMatch(/^Shelf [A-C]/)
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

test('the clerk has planted feet and a full-height silhouette', () => {
  const clerk = new T.Group()
  const unitBox = new T.BoxGeometry()
  dressClerk(clerk, (parent, x, y, z, width, height, depth, _color, geometry = unitBox) => {
    const part = new T.Mesh(geometry)
    part.position.set(x, y, z)
    part.scale.set(width, height, depth)
    parent.add(part)
    return part
  })
  const bounds = new T.Box3().setFromObject(clerk, true)
  expect(bounds.min.y).toBeCloseTo(0)
  expect(bounds.max.y).toBeGreaterThan(1.8)
  const soles = clerk.children.filter((part) => part.position.y < 0.032)
  expect(soles).toHaveLength(2)
  expect(soles[0]?.position.x).toBeLessThan(0)
  expect(soles[1]?.position.x).toBeGreaterThan(0)
})

test('a shopper turns away from a blocking shelf and continues to the next stop', () => {
  const scene = new T.Scene()
  const animate = shoppers(scene, new T.Texture())
  const layout = new Layout(() => 0)
  layout.extend(3)
  const room = layout.rooms[2]
  const shopper = scene.children[0]?.children.at(-1)?.children[0]
  const next = routes[2]?.[1]
  if (!room || !shopper || !next) throw Error('Missing shopper, route or room')

  // The third shopper starts behind the showcase and heads for its front.
  const shelf = { x: room.x, z: room.z + fixtures[0]!.z, w: 3.16, d: 0.74, a: 0 }
  const camera = new T.Vector3()
  function walk(frames: number) {
    for (let i = 0; i < frames; i++) animate(1 / 30, camera, true, layout.rooms, 2, 3, [shelf])
  }
  walk(30)
  expect(shopper.position.z).toBeCloseTo(-1.25, 1)
  expect(Math.cos(shopper.rotation.y)).toBeGreaterThan(0.9)
  walk(30)
  expect(shopper.position.z).toBeLessThan(-1.7)
  expect(Math.cos(shopper.rotation.y)).toBeLessThan(-0.9)
  walk(100)
  expect(Math.hypot(shopper.position.x - next[0], shopper.position.z - next[1])).toBeLessThan(0.06)
})

test('shoppers turn around before meeting head-on and keep walking', () => {
  const scene = new T.Scene()
  const animate = shoppers(scene, new T.Texture())
  const layout = new Layout(() => 0)
  layout.extend(1)
  const room = layout.rooms[0]
  const [left, right, other] =
    scene.children[0]?.children.slice(-3).map((zone) => zone.children[0]) ?? []
  if (!room || !left || !right || !other) throw Error('Missing shoppers or room')

  // Send the first two shoppers toward the same browsing spot from opposite sides.
  room.racks = [{ x: 0, z: -1.45, angle: 0 }]
  left.position.set(-1.7, 0, 0)
  right.position.set(1.7, 0, 0)
  other.position.set(4, 0, 5)
  left.rotation.y = Math.PI / 2
  right.rotation.y = -Math.PI / 2
  const camera = new T.Vector3(12, 1.55, 12)
  const separation = () => left.position.distanceTo(right.position)
  let closest = separation()
  let lastGap = closest
  let turnFrames = 0

  for (let frame = 0; frame < 75; frame++) {
    const leftYaw = left.rotation.y
    const rightYaw = right.rotation.y
    animate(1 / 30, camera, true, layout.rooms, 0, 1)
    const gap = separation()
    closest = Math.min(closest, gap)
    if (gap === lastGap && left.rotation.y !== leftYaw && right.rotation.y !== rightYaw) turnFrames++
    lastGap = gap
  }

  expect(closest).toBeLessThan(3)
  expect(closest).toBeGreaterThan(1.15)
  expect(turnFrames).toBeGreaterThan(3)
  expect(Math.sin(left.rotation.y)).toBeLessThan(-0.2)
  expect(Math.sin(right.rotation.y)).toBeGreaterThan(0.2)
  expect(separation()).toBeGreaterThan(closest + 1)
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

test('all demo and Plex floorplans use strictly straightened orthogonal shelves and vary room layouts', () => {
  for (const [style, poses] of Object.entries(demoFloorplans)) {
    expect(poses, style).toHaveLength(6)
    for (const pose of poses) expect(isOrthogonalAngle(pose.angle), `${style}`).toBe(true)
  }
  for (const [style, poses] of Object.entries(plexFloorplans)) {
    expect(poses, style).toHaveLength(3)
    for (const pose of poses) expect(isOrthogonalAngle(pose.angle), `${style}`).toBe(true)
  }

  // Demo floorplans pick across distinct styles while keeping every shelf straight.
  const seenDemoStyles = new Set<string>()
  for (const seed of [0.05, 0.45, 0.85]) {
    const built = demoLayout(undefined, () => seed)
    seenDemoStyles.add(built.style)
    for (const sec of built.sections) expect(isOrthogonalAngle(sec.angle)).toBe(true)
  }
  expect(seenDemoStyles.size).toBe(3)

  // Generated Plex rooms vary floorplan styles without back-to-back repeats and keep shelves orthogonal.
  let step = 0
  const seq = [0.1, 0.7, 0.3, 0.9, 0.2, 0.6, 0.4, 0.8]
  const layout = new Layout(() => seq[step++ % seq.length]!)
  layout.extend(12)
  const seenPlexStyles = new Set<string>()
  for (const [i, room] of layout.rooms.entries()) {
    seenPlexStyles.add(room.style)
    if (i > 0) expect(room.style).not.toBe(layout.rooms[i - 1]!.style)
    for (const rack of room.racks) expect(isOrthogonalAngle(rack.angle)).toBe(true)
  }
  expect(seenPlexStyles.size).toBeGreaterThanOrEqual(3)
})

test('selectPopularPosters picks from higher-popularity movies and randomly sorts them without duplicates', () => {
  const candidates = Array.from({ length: 30 }, (_, i) => i)
  // Higher ID = higher popularity score (29 is most popular, 0 is least popular).
  const score = (id: number) => id * 10
  let s1 = 1
  const rng1 = () => {
    s1 = (s1 * 16807) % 2147483647
    return (s1 - 1) / 2147483646
  }
  let s2 = 999
  const rng2 = () => {
    s2 = (s2 * 16807) % 2147483647
    return (s2 - 1) / 2147483646
  }

  const pickA = selectPopularPosters(candidates, score, 6, rng1)
  const pickB = selectPopularPosters(candidates, score, 6, rng2)

  expect(pickA).toHaveLength(6)
  expect(new Set(pickA).size).toBe(6)
  // Every selected poster comes from the top popular pool (top 16 of 30 => IDs 14..29).
  for (const id of [...pickA, ...pickB]) expect(id).toBeGreaterThanOrEqual(14)
  // Different RNG seeds produce distinct random orderings.
  expect(pickA).not.toEqual(pickB)
  // Not strictly sorted descending by popularity (randomly sorted).
  const sortedDesc = [...pickA].sort((a, b) => b - a)
  expect(pickA).not.toEqual(sortedDesc)

  // Small section backfills from fallback only when needed, with no duplicates.
  const backfilled = selectPopularPosters([2, 5], score, 5, rng1, [5, 10, 20, 25, 29])
  expect(backfilled).toHaveLength(5)
  expect(new Set(backfilled).size).toBe(5)
  expect(backfilled).toEqual(expect.arrayContaining([2, 5]))
})

test('randomGenreSpot picks across distinct genres and stays deterministic for single-genre libraries', () => {
  const single = new Floor('movie')
  single.stock(
    Array.from({ length: 60 }, (_, i) => ({
      key: String(i),
      title: 'Action ' + i,
      genre: 'Action',
      type: 'movie',
      id: -1,
    })) as PlexMovie[],
  )
  expect(randomGenreSpot(single, () => 0.99)).toEqual({ genre: 'Action', aisle: 0, shelf: 0 })

  const multi = new Floor('movie')
  const genres = ['Action', 'Comedy', 'Horror', 'Sci-Fi']
  multi.stock(
    genres.flatMap((genre, g) =>
      Array.from({ length: 48 }, (_, i) => ({
        key: `${g}-${i}`,
        title: `${genre} ${i}`,
        genre,
        type: 'movie',
        id: -1,
      })),
    ) as PlexMovie[],
  )
  const seen = new Set<string>()
  for (const roll of [0.05, 0.3, 0.6, 0.9]) {
    const spot = randomGenreSpot(multi, () => roll)
    expect(spot).toBeDefined()
    seen.add(spot!.genre)
  }
  expect(seen.size).toBe(4)
  expect(findGenreSpot(multi, 'Horror')).toEqual({ genre: 'Horror', aisle: 2, shelf: 0 })
})

test('hasPairedBack identifies back-to-back gondolas and stockConcessionSlot populates open shelves', () => {
  expect(hasPairedBack(plexFloorplans.island[0], plexFloorplans.island, 0.74)).toBe(true)
  expect(hasPairedBack(plexFloorplans.island[1], plexFloorplans.island, 0.74)).toBe(true)
  expect(hasPairedBack(plexFloorplans.island[2], plexFloorplans.island, 0.74)).toBe(false)
  for (const rack of plexFloorplans.gallery) {
    expect(hasPairedBack(rack, plexFloorplans.gallery, 0.74)).toBe(false)
  }
  expect(hasPairedBack(demoFloorplans.gondola[0]!, demoFloorplans.gondola, 0.91)).toBe(true)
  expect(hasPairedBack(demoFloorplans.gondola[1]!, demoFloorplans.gondola, 0.91)).toBe(true)
  expect(hasPairedBack(demoFloorplans.gondola[3]!, demoFloorplans.gondola, 0.91)).toBe(false)

  const geo = new T.BoxGeometry()
  const mat = new T.MeshBasicMaterial()
  const makeBox = (g: T.Group, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const m = new T.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.scale.set(w, h, d)
    g.add(m)
    return m
  }
  for (const detailed of [false, true]) {
    for (let seed = 0; seed < 4; seed++) {
      const g = new T.Group()
      stockConcessionSlot(makeBox, g, 0, 0.314, 0.325, 1, seed, detailed)
      expect(g.children.length).toBeGreaterThanOrEqual(2)
      for (const child of g.children) {
        expect(child.position.y).toBeGreaterThan(0.314)
        expect(child.position.y + child.scale.y / 2).toBeLessThan(0.314 + 0.65)
        expect(child.position.z - child.scale.z / 2).toBeGreaterThan(0.035)
        expect(child.position.z + child.scale.z / 2).toBeLessThan(0.37)
      }
    }
  }
  geo.dispose()
  mat.dispose()
})

test('categoryDestinations returns one entry per category pointing to its starting aisle and shelf', () => {
  const floor = new Floor('movie')
  const items: PlexMovie[] = [
    ...Array.from({ length: 60 }, (_, i) => ({
      key: String(i + 1),
      type: 'movie',
      title: `Action ${String(i + 1).padStart(2, '0')}`,
      genre: 'Action',
      id: -1,
    })),
    ...Array.from({ length: 12 }, (_, i) => ({
      key: String(100 + i),
      type: 'movie',
      title: `Comedy ${i + 1}`,
      genre: 'Comedy',
      id: -1,
    })),
    ...Array.from({ length: 40 }, (_, i) => ({
      key: String(200 + i),
      type: 'movie',
      title: `Drama ${i + 1}`,
      genre: 'Drama',
      id: -1,
    })),
  ] as PlexMovie[]
  floor.stock(items)

  const destinations = categoryDestinations(floor)
  expect(destinations.map((d) => ({ name: d.name, count: d.count }))).toEqual([
    { name: 'Action', count: 60 },
    { name: 'Comedy', count: 12 },
    { name: 'Drama', count: 40 },
  ])
  for (const dest of destinations) {
    const loc = floor.locate(dest.firstId)
    expect(dest.aisle).toBe(loc.aisle)
    expect(dest.shelf).toBe(loc.shelf)
  }
  expect(destinations[0]!.aisle).toBe(0)
  expect(destinations[1]!.aisle).toBe(1)
  expect(destinations[2]!.aisle).toBe(1)
})
