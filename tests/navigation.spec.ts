import { expect, test } from '@playwright/test'
import { hasPairedBack } from '../src/concessions'
import {
  crossingZ,
  demoSize,
  depth,
  fixtures,
  laneX,
  rackSize,
  returnsDesk,
  sectionSize,
  spacing,
} from '../src/floor'
import {
  aislePillars,
  demoFloorplans,
  plexFloorplans,
  popcornStations,
  popcornStationSize,
  type FloorplanStyle,
  type Pose,
} from '../src/layout'

type Footprint = { x: number; z: number; width: number; depth: number; pose?: Pose }

function shelf(pose: Pose, size: typeof rackSize) {
  const sideways = Math.abs(Math.sin(pose.angle)) > 0.5
  return {
    x: pose.x,
    z: pose.z,
    pose,
    width: sideways ? size.headerDepth : size.width,
    depth: sideways ? size.width : size.headerDepth,
  }
}

// Orthogonal obstacles expand by the player's radius on both axes. Allow
// steering room beyond the 0.74 player and 0.90 shopper diameters.
function checkPassages(width: number, length: number, obstacles: Footprint[]) {
  const passage = 1.5
  for (const [i, a] of obstacles.entries()) {
    const toWall = Math.min(
      (width - a.width) / 2 - Math.abs(a.x),
      (length - a.depth) / 2 - Math.abs(a.z),
    )
    expect(toWall, 'wall beside fixture ' + i).toBeGreaterThanOrEqual(passage + 0.21)
    for (const [j, b] of obstacles.entries()) {
      if (i >= j) continue
      const gap = Math.max(
        Math.abs(a.x - b.x) - (a.width + b.width) / 2,
        Math.abs(a.z - b.z) - (a.depth + b.depth) / 2,
      )
      const pair = 'fixtures ' + i + ' and ' + j
      if (gap < 1e-6 && a.pose && b.pose) {
        // Only a closed, back-to-back unit may omit a passage.
        expect(hasPairedBack(a.pose, [b.pose], Math.min(a.width, a.depth)), pair).toBe(true)
        expect(gap, pair).toBeCloseTo(0)
      } else expect(gap, pair).toBeGreaterThanOrEqual(passage)
    }
  }
}

for (const style of Object.keys(plexFloorplans) as FloorplanStyle[]) {
  test('Plex ' + style + ' leaves wall paths, shelf gaps and both exit lanes walkable', () => {
    const racks = plexFloorplans[style]
    const obstacles = [
      ...racks.map((pose) => shelf(pose, rackSize)),
      ...aislePillars(style, racks.length),
    ]
    checkPassages(spacing, depth, obstacles)
    for (const { x, z, width, depth } of obstacles) {
      expect(Math.abs(x - laneX) - width / 2).toBeGreaterThanOrEqual(0.75)
      expect(Math.abs(z - crossingZ) - depth / 2).toBeGreaterThanOrEqual(0.75)
    }
  })
}

for (const [style, racks] of Object.entries(demoFloorplans)) {
  test('demo ' + style + ' leaves walkable paths around shelves and returns', () => {
    checkPassages(demoSize, demoSize, [
      shelf(fixtures[0], rackSize),
      ...racks.map((pose) => shelf(pose, sectionSize)),
      returnsDesk,
    ])
  })
}

test('demo popcorn stations cover both ends of the store without crowding fixtures', () => {
  const stations = popcornStations({ demo: true, exits: [] })
  expect(stations).toHaveLength(2)
  expect(stations.some(({ z }) => z < 0)).toBe(true)
  expect(stations.some(({ z }) => z > 0)).toBe(true)

  for (const racks of Object.values(demoFloorplans)) {
    for (const station of stations) {
      for (const fixture of [
        returnsDesk,
        shelf(fixtures[0], rackSize),
        ...racks.map((pose) => shelf(pose, sectionSize)),
      ]) {
        const xGap = Math.abs(station.x - fixture.x) - (popcornStationSize.width + fixture.width) / 2
        const zGap = Math.abs(station.z - fixture.z) - (popcornStationSize.depth + fixture.depth) / 2
        expect(Math.max(xGap, zGap)).toBeGreaterThanOrEqual(0.9)
      }
    }
  }
})

test('Plex popcorn stations tuck against a solid wall and leave both exit lanes clear', () => {
  const exits = [
    { x: -1, z: 0, aisle: 1 },
    { x: 1, z: 0, aisle: 2 },
    { x: 0, z: 1, aisle: 3 },
    { x: 0, z: -1, aisle: 4 },
  ]
  for (const [i, exit] of exits.entries()) {
    for (const roomExits of [[], [exit], ...exits.slice(i + 1).map((next) => [exit, next])]) {
      const stations = popcornStations({ demo: false, exits: roomExits })
      expect(stations).toHaveLength(1)
      const [station] = stations
      if (!station) throw Error('Missing popcorn station')
      const sideways = Math.abs(Math.sin(station.angle)) > 0.5
      const { width, depth } = popcornStationSize
      const wall = sideways ? { x: Math.sign(station.x), z: 0 } : { x: 0, z: 1 }
      expect(roomExits.some(({ x, z }) => x === wall.x && z === wall.z)).toBe(false)
      expect(Math.abs(station.x - laneX) - (sideways ? depth : width) / 2).toBeGreaterThan(0.75)
      expect(Math.abs(station.z - crossingZ) - (sideways ? width : depth) / 2).toBeGreaterThan(0.75)
    }
  }
})
