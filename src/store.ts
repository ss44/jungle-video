import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import * as art from './art'
import { shoppers, type ShopperObstacle } from './shoppers'
import { dressClerk } from './clerk'
import { featured } from './catalog'
import type { Collection } from './collection'
import { matchPopularInLibrary } from './discovery'
import {
  alphabetical,
  caseStep,
  categories,
  columns,
  crossingZ,
  demoSize,
  depth,
  fixtures,
  laneX,
  plankBaseY,
  primaryCategory,
  rackSize,
  returnsDesk,
  rowHeight,
  sectionSize,
  spacing,
} from './floor'
import {
  concessionHeaders,
  hasPairedBack,
  popcornMarqueeY,
  stockConcessionSlot,
  stockPopcornStation,
} from './concessions'
import {
  Layout,
  aislePillars,
  demoLayout,
  floorPlan,
  popcornStations,
  popcornStationSize,
  selectPopularPosters,
  type DemoFloorplanStyle,
  type DemoSection,
  type Plan,
} from './layout'
import type { PlexMovie } from './plex'
import { drawMap, guide } from './wayfinding'

type Paint = string | T.Texture
const pi = Math.PI
const ink = '#07132b',
  blue = '#153582',
  gold = '#ffb12c'
const cube = new T.BoxGeometry()
const flat = new T.PlaneGeometry()
const plastic = new RoundedBoxGeometry(1, 1, 1, 1, 0.028)
const up = new T.Vector3(0, 1, 0)

let cachedSurfaces:
  | {
      soft: T.CanvasTexture
      shade: T.CanvasTexture
      oak: T.CanvasTexture
      ceiling: T.CanvasTexture
      concessions: T.CanvasTexture[]
      popcornSign: T.CanvasTexture
    }
  | undefined

function surfaces(brand: HTMLImageElement, server?: string) {
  cachedSurfaces ??= {
    soft: art.fade(true),
    shade: art.fade(),
    oak: art.wood(),
    ceiling: art.ceiling(),
    concessions: concessionHeaders.map((label) => art.marquee(label, true, 0.5)),
    popcornSign: art.marquee('FREE POPCORN', true, 0.5),
  }
  return {
    ...cachedSurfaces,
    brand,
    neon: art.neon(server),
  }
}

function bakeStaticGeometry(scene: T.Group) {
  // Bake static geometry into one draw call per material. Keep the individual
  // cases, poster frames and shelves for precise picking and occlusion tests.
  scene.updateMatrixWorld(true)
  const batches = new Map<T.MeshBasicMaterial, T.BufferGeometry[]>()
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || obj.material.transparent) return
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    geo.applyMatrix4(obj.matrixWorld)
    const normal = geo.attributes.normal
    const position = geo.attributes.position
    if (normal && position) {
      const colors = new Float32Array(normal.count * 3)
      for (let i = 0; i < normal.count; i++) {
        const height = position.getY(i)
        const amount =
          (1 - 0.61 * Math.abs(normal.getX(i)) - 0.58 * Math.max(0, -normal.getY(i))) *
          (0.46 + 0.54 * Math.min(1, height / 1.35))
        colors.fill(amount, i * 3, i * 3 + 3)
      }
      geo.setAttribute('color', new T.BufferAttribute(colors, 3))
      obj.material.vertexColors = true
    }
    let list = batches.get(obj.material)
    if (!list) {
      list = []
      batches.set(obj.material, list)
    }
    list.push(geo)
    obj.visible = false
  })
  batches.forEach((parts, mat) => {
    const merged = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    if (merged) scene.add(new T.Mesh(merged, mat))
  })
}

function disposeGroup(group: T.Object3D, retained: WeakSet<T.Texture>) {
  const materials = new Set<T.Material>()
  const geometry = new Set<T.BufferGeometry>()
  const textures = new Set<T.Texture>()
  group.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    if (obj.geometry !== cube && obj.geometry !== plastic && obj.geometry !== flat)
      geometry.add(obj.geometry)
    if (obj.material.map && !retained.has(obj.material.map)) textures.add(obj.material.map)
    materials.add(obj.material)
  })
  for (const resource of [...materials, ...geometry, ...textures]) resource.dispose()
  group.clear()
}

function createPopularityIndex(collection: Collection) {
  const featuredRank = new Map<number, number>(featured.map((id, idx) => [id, idx]))
  let cacheKey = ''
  let popularRank = new Map<number, number>()
  let byCategory = new Map<string, number[]>()

  function ensureFresh() {
    if (!collection.floor) return
    const revSum = collection.floor.revisions.reduce((sum, rev) => sum + (rev ?? 0), 0)
    const nextKey = `${collection.order.length}:${revSum}`
    if (nextKey === cacheKey) return
    cacheKey = nextKey
    popularRank = new Map()
    byCategory = new Map()
    const matched = matchPopularInLibrary(collection.items, collection.order)
    for (const entry of matched.matches) popularRank.set(entry.id, entry.rank)
    for (const id of collection.order) {
      const item = collection.items[id]
      if (!item) continue
      const cat = primaryCategory(item)
      let list = byCategory.get(cat)
      if (!list) {
        list = []
        byCategory.set(cat, list)
      }
      list.push(id)
    }
  }

  function score(id: number): number {
    const item = collection.items[id]
    if (!item) return -1
    if (collection.floor) {
      const plexItem = item as PlexMovie
      const rank = popularRank.get(id)
      const rankScore = rank !== undefined ? 10000 - rank : 0
      const ratingScore = (plexItem.ratingScore ?? 0) * 10
      const activityScore = (plexItem.watched ? 1 : 0) + (plexItem.lastViewedAt ? 0.5 : 0)
      return rankScore + ratingScore + activityScore
    }
    if (collection.discovery && 'category' in item) {
      if (item.rank !== undefined) return 10000 - item.rank
      return item.category === 'trending' ? 5000 : 1000
    }
    const idx = featuredRank.get(id)
    return idx !== undefined ? 100 - idx : 10
  }

  return {
    forAisle(aisleItems: PlexMovie[], count: number) {
      ensureFresh()
      if (!aisleItems.length || count <= 0) return []
      const candidates: number[] = []
      for (const cat of categories(aisleItems)) {
        const list = byCategory.get(cat)
        if (list) candidates.push(...list)
      }
      const source = candidates.length ? candidates : aisleItems.map((item) => item.id)
      return selectPopularPosters(
        source.filter((id) => collection.items[id] !== undefined),
        score,
        count,
      )
    },
    forSection(sectionIds: number[], count: number) {
      if (count <= 0) return []
      const validSection = sectionIds.filter((id) => collection.items[id] !== undefined)
      const validFallback = collection.order.filter((id) => collection.items[id] !== undefined)
      return selectPopularPosters(validSection, score, count, Math.random, validFallback)
    },
  }
}

type PopularityIndex = ReturnType<typeof createPopularityIndex>

function isWallSlotBlockedByRack(wallIndex: number, wx: number, wz: number, racks: Plan['racks']) {
  for (const rack of racks) {
    const alongZ = Math.abs(Math.sin(rack.angle)) > 0.5
    const hx = (alongZ ? rackSize.depth : rackSize.width) / 2
    const hz = (alongZ ? rackSize.width : rackSize.depth) / 2
    if (wallIndex % 2 === 1) {
      if (Math.abs(rack.x - wx) < 1.55 && Math.abs(wz - rack.z) < hz + 0.55) return true
    } else if (Math.abs(rack.z - wz) < 1.55 && Math.abs(wx - rack.x) < hx + 0.55) {
      return true
    }
  }
  return false
}

function buildAisle(
  collection: Collection,
  shared: ReturnType<typeof surfaces>,
  popularity: PopularityIndex,
  index: number,
  detailed: boolean,
  plan: Plan,
  sections: DemoSection[],
  offset: { x: number; z: number },
) {
  const scene = new T.Group()
  const { soft, shade, oak, neon, ceiling, concessions } = shared
  const materials = new Map<Paint, T.MeshBasicMaterial>()
  const targets: T.Mesh[] = []
  const clerkTargets: T.Mesh[] = []
  const blockers: T.Mesh[] = []
  const obstacles: ShopperObstacle[] = []
  const wallPosterIds: number[] = []
  function group(x: number, y: number, z: number, angle = 0) {
    const g = new T.Group()
    scene.add(g)
    g.position.set(x, y, z)
    g.rotation.y = angle
    return g
  }
  const room = group(0, 0, 0)
  function material(fill: Paint) {
    if (!materials.has(fill))
      materials.set(
        fill,
        new T.MeshBasicMaterial(typeof fill === 'string' ? { color: fill } : { map: fill }),
      )
    return materials.get(fill)!
  }
  function box(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    fill: Paint,
    geo: T.BufferGeometry = cube,
  ) {
    const m = new T.Mesh(geo, material(fill))
    m.position.set(x, y, z)
    m.scale.set(w, h, d)
    g.add(m)
    return m
  }
  function plane(g: T.Group, x: number, y: number, z: number, w: number, h: number, fill: Paint) {
    return box(g, x, y, z, w, h, 1, fill, flat)
  }
  function wash(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: string,
    opacity: number,
    map = soft,
    add = false,
  ) {
    const m = new T.Mesh(
      flat,
      new T.MeshBasicMaterial({
        map,
        color,
        opacity,
        transparent: true,
        depthWrite: false,
        blending: add ? T.AdditiveBlending : T.NormalBlending,
      }),
    )
    m.position.set(x, y, z)
    m.scale.set(w, h, 1)
    g.add(m)
    return m
  }
  function shadow(g: T.Group, w: number, d: number) {
    wash(g, 0, 0.008, 0, w * 1.6, d + 1.6, '#010413', 0.94).rotation.x = -pi / 2
    wash(g, 0, 0.009, 0, w * 1.4, d + 0.8, '#00000a', 0.95).rotation.x = -pi / 2
  }
  function obstacle(g: T.Group, w: number, d: number) {
    obstacles.push({ x: offset.x + g.position.x, z: offset.z + g.position.z, w, d, a: g.rotation.y })
    shadow(g, w, d)
    wash(g, 0, 0.01, d / 2, w * 1.25, 0.72, '#00000a', 0.84).rotation.x = -pi / 2
  }
  function pillar(x: number, z: number, w: number, d: number, top: number) {
    const col = group(x, 0, z)
    obstacle(col, w, d)
    blockers.push(box(col, 0, top / 2, 0, w, top, d, '#142c64'))
    box(col, 0, 1.25, 0, w + 0.04, 2.5, d + 0.04, oak)
    box(col, 0, 0.08, 0, w + 0.08, 0.16, d + 0.08, ink)
    for (let j = 0; j < 3; j++)
      box(col, 0, 2.88 - j * 0.135, 0, w + 0.06, 0.1, d + 0.06, ['#ffbd32', '#f77621', '#c73826'][j]!)
  }
  function wallPoster(wall: T.Group, x: number, y: number, id: number) {
    // Keep the back of the hover outline clear of the wall paneling.
    const frame = box(wall, x, y, 0.11, 1.28, 1.88, 0.06, ink)
    if (!detailed) {
      box(wall, x, y, 0.135, 1.19, 1.785, 0.02, art.colors[id % art.colors.length]!)
      return
    }
    frame.userData.id = id
    frame.userData.poster = true
    targets.push(frame)
    wallPosterIds.push(id)
    plane(wall, x, y, 0.141, 1.19, 1.785, collection.tape(id).cover)
    wash(wall, x, y - 0.02, 0.143, 1.2, 1.8, '#000322', 0.36, shade).rotation.z = pi
  }
  function tape(g: T.Group, id: number, x: number, y: number, z: number, spine = false, s = 1) {
    if (!detailed) {
      box(g, x, y + 0.325, z - 0.06, 0.43, 0.65, 0.12, art.colors[id % art.colors.length]!)
      return
    }
    const cover = collection.tape(id)
    const w = (spine ? 0.133 : 0.432) * s,
      h = 0.649 * s,
      d = (spine ? 0.43 : 0.122) * s
    const body = box(g, x, y + h / 2, z - d / 2, w, h, d, '#141321', s === 1 ? plastic : cube)
    plane(g, x, y + h / 2, z + 0.001, w - 0.014 * s, h - 0.017 * s, spine ? cover.spine : cover.cover)
    if (!spine) {
      for (const side of [-1, 1]) {
        const edge = plane(g, x + (side * w) / 2, y + h / 2, z - d / 2, d * 0.94, h * 0.965, cover.spine)
        edge.rotation.y = (side * pi) / 2
      }
    }
    body.userData.id = id
    targets.push(body)
    return body
  }
  function shelf(g: T.Group, w: number, h: number, d: number, closedBack = false) {
    obstacle(g, w, d)
    blockers.push(box(g, 0, h / 2, 0, w - 0.04, h, 0.065, '#100f19'))
    blockers.push(box(g, 0, 0.141, 0, w, 0.28, d, blue))
    box(g, 0, 0.06, 0, w + 0.01, 0.12, d + 0.015, ink)
    for (const side of [-1, 1]) {
      blockers.push(box(g, side * (w / 2 - 0.041), h / 2, 0, 0.082, h, d, oak))
      box(g, side * (w / 2 - 0.041), h / 2, d / 2, 0.087, h, 0.036, '#df9152')
      box(g, side * (w / 2 - 0.041), h / 2, d / 2 + 0.02, 0.057, h, 0.006, '#a75f34')
    }
    if (closedBack) {
      blockers.push(box(g, 0, h / 2, -(d / 2 - 0.03), w - 0.04, h, 0.06, '#142c64'))
      box(g, 0, h - 0.04, -(d / 2 - 0.005), w - 0.04, 0.04, 0.02, gold)
    }
  }
  function endPanels(first: T.Group, size: typeof rackSize, height: number) {
    const span = size.headerDepth + size.depth
    for (const side of [-1, 1]) {
      const x = side * (size.width / 2 + 0.04)
      box(first, x, height / 2, -size.headerDepth / 2, 0.09, height, span, oak)
      box(first, x, height + 0.02, -size.headerDepth / 2, 0.11, 0.04, span + 0.04, gold)
    }
  }
  function plankTrim(g: T.Group, y: number, w: number, d: number) {
    box(g, 0, y - 0.037, d / 2, w, 0.076, 0.04, '#783912')
    box(g, 0, y - 0.025, d / 2 + 0.022, w, 0.047, 0.009, oak)
    box(g, 0, y - 0.008, d / 2 + 0.027, w, 0.01, 0.004, '#e9a567')
    wash(g, 0, y - 0.155, d / 2 + 0.03, w - 0.13, 0.156, '#08020c', 0.54, shade)
  }
  function plank(g: T.Group, y: number, w: number, d: number) {
    blockers.push(box(g, 0, y - 0.038, 0, w, 0.076, d, oak))
    plankTrim(g, y, w, d)
  }
  function header(g: T.Group, label: string, w: number, h: number, y: number, d: number, large = false) {
    blockers.push(box(g, 0, y, 0, w, h, d, ink, plastic))
    plane(
      g,
      0,
      y,
      d / 2 + 0.002,
      w - 0.032,
      h - 0.022,
      art.marquee(label, large, collection.floor ? 0.5 : 1),
    )
    box(g, 0, y + h / 2 - 0.004, 0, w - 0.018, 0.014, d - 0.01, '#5878be')
  }

  function addClerk(desk: T.Group) {
    const clerk = group(desk.position.x, 0, desk.position.z + returnsDesk.depth / 2 + 0.44, pi)
    dressClerk(clerk, box)
    clerk.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      clerkTargets.push(part)
      blockers.push(part)
    })
    obstacle(clerk, 0.74, 0.6)
  }

  const stations = popcornStations(plan)
  for (const { x, z, angle } of stations) {
    const station = group(x, 0, z, angle)
    const { width, depth } = popcornStationSize
    obstacle(station, width, depth)
    blockers.push(...stockPopcornStation(box, station))
    plane(station, 0, popcornMarqueeY, depth / 2 + 0.004, width - 0.12, 0.205, shared.popcornSign)
  }
  function behindPopcorn(wall: T.Group, slot: number) {
    const x = wall.position.x + slot * Math.cos(wall.rotation.y)
    const z = wall.position.z - slot * Math.sin(wall.rotation.y)
    return stations.some((station) => Math.hypot(x - station.x, z - station.z) < 1.23)
  }

  function stockReturnsCounter(desk: T.Group) {
    box(desk, -0.65, 1.24, 0.32, 0.52, 0.16, 0.26, '#0d1936')
    box(desk, -0.65, 1.27, 0.46, 0.34, 0.05, 0.02, '#ffcf39')
    box(desk, 0.65, 1.26, 0.34, 0.42, 0.2, 0.24, '#e04f3d')
    box(desk, 0.65, 1.34, 0.34, 0.38, 0.07, 0.22, '#ffcf39')
  }

  const floor = collection.floor
  const items = floor?.contents(index) ?? []
  const carpet = detailed ? guide(plan) : '#152551'
  const map = detailed ? art.paint(768, 432, (c) => drawMap(c, plan)) : undefined
  function wallMap(wall: T.Group, x: number) {
    if (!map) return
    box(wall, x, 1.52, 0.13, 3.28, 1.88, 0.14, ink)
    plane(wall, x, 1.52, 0.204, 3.16, 1.78, map)
  }
  if (map) {
    // Suspend the overhead directory board vertically from the ceiling on twin rods.
    const hanging = group(0, 0, 2.83)
    const signY = 3.12
    const signW = 2.26
    const signH = 1.32
    const signD = 0.09
    const topY = signY + signH / 2
    const rodH = 4.12 - topY
    for (const side of [-0.88, 0.88]) {
      box(hanging, side, topY + rodH / 2, 0, 0.028, rodH, 0.028, ink)
      box(hanging, side, 4.105, 0, 0.12, 0.03, 0.12, '#0b1838')
      box(hanging, side, topY + 0.015, 0, 0.1, 0.03, 0.1, '#5878be')
    }
    blockers.push(box(hanging, 0, signY, 0, signW, signH, signD, ink))
    box(hanging, 0, signY + signH / 2 - 0.008, 0, signW - 0.02, 0.018, signD + 0.01, '#5878be')
    box(hanging, 0, signY - signH / 2 + 0.008, 0, signW - 0.02, 0.018, signD + 0.01, gold)
    plane(hanging, 0, signY, signD / 2 + 0.003, 2.16, 1.215, map)
    const back = plane(hanging, 0, signY, -(signD / 2 + 0.003), 2.16, 1.215, map)
    back.rotation.y = pi
  }
  if (floor) {
    const half = spacing / 2
    const top = 4.12
    plane(room, 0, 0, 0, spacing, depth, carpet).rotation.x = -pi / 2
    plane(room, 0, top, 0, spacing, depth, ceiling).rotation.x = pi / 2
    for (const x of [-3.2, 0, 3.2]) {
      for (const z of [-3, 1.2, 4.4]) {
        box(room, x, top - 0.07, z, 1, 0.08, 2, '#fffdea')
        if (detailed) {
          wash(room, x, top - 0.12, z, 3.5, 4.45, '#ffdeb4', 0.66, soft, true).rotation.x = pi / 2
          wash(room, x, 0.002, z, 5.6, 6.2, '#ffeada', 0.095, soft, true).rotation.x = -pi / 2
        }
      }
    }
    const posterSlots: { wall: T.Group; x: number }[] = []
    for (let i = 0; i < 4; i++) {
      const angle = (i * pi) / 2
      const wall = group(-Math.sin(angle) * half, 0, (-Math.cos(angle) * depth) / 2, angle)
      const w = i % 2 ? depth : spacing
      const exit = plan.exits.find(
        (e) => e.x === Math.round(-Math.sin(angle)) && e.z === Math.round(-Math.cos(angle)),
      )
      if (exit) {
        const lane = i % 2 ? -crossingZ * Math.sin(angle) : laneX * Math.cos(angle)
        const sign = group(
          wall.position.x + lane * Math.cos(angle),
          0,
          wall.position.z - lane * Math.sin(angle),
          angle,
        )
        if (detailed) header(sign, 'AISLE ' + exit.aisle, 2.25, 0.44, 3.12, 0.14, true)
        for (const side of [-1, 1]) box(sign, side * 0.86, 3.72, 0, 0.025, 0.8, 0.025, ink)
        continue
      }
      obstacles.push({
        x: offset.x + wall.position.x,
        z: offset.z + wall.position.z,
        w,
        d: 0.16,
        a: angle,
      })
      blockers.push(box(wall, 0, top / 2, -0.06, w, top, 0.12, '#142c64'))
      box(wall, 0, 1.25, 0.01, w, 2.5, 0.09, '#a96540')
      for (let j = 0; j < 3; j++)
        box(wall, 0, 2.88 - j * 0.135, 0.07, w, 0.115, 0.04, ['#ffbd32', '#f77621', '#c73826'][j]!)
      if (!i) {
        wash(wall, 0, 3.5, 0.13, 6.5, 1.14, '#fb1267', 0.42, soft, true)
        wash(wall, 0, 3.5, 0.14, 5, 0.96, 'white', 1, neon)
      }
      if (i === 2) wallMap(wall, 0)
      const candidates =
        i === 0
          ? [-3.5, -1.75, 0, 1.75, 3.5]
          : i === 2
            ? [-3.35, 3.35]
            : [-4.5, -2.7, -0.9, 0.9, 2.7, 4.5]
      for (const x of candidates) {
        const wx = wall.position.x + x * Math.cos(angle)
        const wz = wall.position.z - x * Math.sin(angle)
        if (!isWallSlotBlockedByRack(i, wx, wz, plan.racks)) posterSlots.push({ wall, x })
      }
    }
    const chosenPosters = popularity.forAisle(items, posterSlots.length)
    chosenPosters.forEach((posterId, idx) => {
      const slot = posterSlots[idx]
      if (slot && !behindPopcorn(slot.wall, slot.x)) wallPoster(slot.wall, slot.x, 1.48, posterId)
    })
    for (const { x, z, width, depth } of aislePillars(plan.style, plan.racks.length))
      pillar(x, z, width, depth, top)
    if (plan.style === 'corridor') {
      for (const z of [-4.85, -1.1]) {
        box(room, 0, top - 0.16, z, spacing - 0.1, 0.32, 0.18, '#0a2050')
        box(room, 0, top - 0.33, z, spacing - 0.1, 0.03, 0.22, gold)
      }
    }
    const slots = items.map((item) => ({ item, ...floor.locate(item.id) }))
    const stockedRacks = plan.racks
      .map((rackSpec, side) => ({ rackSpec, side, cases: slots.filter((slot) => slot.shelf === side) }))
      .filter((entry) => entry.cases.length > 0)
    const activePoses = stockedRacks.map((entry) => entry.rackSpec)
    for (const { rackSpec, side, cases } of stockedRacks) {
      const { x, z, angle, category, detail } = rackSpec
      const rack = group(x, 0, z, angle)
      const rows = side ? floor.sideRows : 2
      const height = 1.84 + (rows - 2) * rowHeight
      const closedBack = hasPairedBack(rackSpec, activePoses, rackSize.depth)
      shelf(rack, rackSize.width, height, rackSize.depth, closedBack)
      if (closedBack && side === 0) endPanels(rack, rackSize, 1.84 + (floor.sideRows - 2) * rowHeight)
      for (let row = 0; row < rows; row++) plank(rack, plankBaseY + row * rowHeight, 3.08, 0.76)
      const occupied = new Set<string>()
      for (const slot of cases) {
        const col = Math.round(slot.x / caseStep + 2.5)
        occupied.add(slot.row + ':' + col)
        tape(rack, slot.item.id, slot.x, slot.y, 0.325)
      }
      // Fill any remaining open front shelf slots with candy, popcorn, and retro toys.
      for (let row = 0; row < rows; row++) {
        const py = plankBaseY + (rows - row - 1) * rowHeight
        for (let col = 0; col < columns; col++) {
          if (occupied.has(row + ':' + col)) continue
          stockConcessionSlot(
            box,
            rack,
            (col - 2.5) * caseStep,
            py,
            0.325,
            1,
            index * 29 + side * 11 + row * 7 + col * 3,
            detailed,
          )
        }
      }
      const sign = [category, detail].filter(Boolean).join(' · ') || 'Aisle ' + (index + 1)
      if (detailed)
        header(rack, sign.toUpperCase(), 3.24, 0.35, height + 0.143, rackSize.headerDepth, true)
      else box(rack, 0, height + 0.143, 0, 3.24, 0.35, rackSize.headerDepth, ink)
      box(rack, 0, height - 0.042, 0.348, 3.04, 0.018, 0.074, gold)
      if (!closedBack) {
        // Stock the exposed back of the shelving unit with concessions and a marquee sign.
        const back = new T.Group()
        back.rotation.y = pi
        rack.add(back)
        for (let row = 0; row < rows; row++) {
          const py = plankBaseY + row * rowHeight
          plankTrim(back, py, 3.08, 0.76)
          for (let col = 0; col < columns; col++) {
            stockConcessionSlot(
              box,
              back,
              (col - 2.5) * caseStep,
              py,
              0.325,
              1,
              index * 31 + side * 13 + row * 5 + col * 3 + 1,
              detailed,
            )
          }
        }
        const signTex = concessions[(index + side) % concessions.length]!
        plane(
          back,
          0,
          height + 0.143,
          rackSize.headerDepth / 2 + 0.002,
          3.24 - 0.032,
          0.35 - 0.022,
          signTex,
        )
        box(back, 0, height - 0.042, 0.348, 3.04, 0.018, 0.074, gold)
      }
    }
  } else {
    const half = demoSize / 2,
      top = 4.12
    plane(room, 0, 0, 0, 2 * half, 2 * half, carpet).rotation.x = -pi / 2
    plane(room, 0, top, 0, 2 * half, 2 * half, ceiling).rotation.x = pi / 2
    for (const x of [-6.4, -3.2, 0, 3.2, 6.4]) {
      for (const z of [-6.4, -2.9, 1.2, 6.4]) {
        if (z === -2.9 && Math.abs(x) > 4) continue
        box(room, x, top - 0.04, z, 1.05, 0.07, 2.13, '#777377')
        box(room, x, top - 0.083, z, 0.96, 0.025, 2.01, '#fffdea')
        box(room, x, top - 0.1, z, 0.025, 0.01, 2.02, '#eae1c4')
        wash(room, x, top - 0.12, z, 3.5, 4.45, '#ffdeb4', 0.66, soft, true).rotation.x = pi / 2
        wash(room, x, 0.002, z, 5.6, 6.2, '#ffeada', 0.095, soft, true).rotation.x = -pi / 2
      }
    }
    const sectionBuckets = new Map<number, { wall: T.Group; x: number }[]>()
    for (let i = 0; i < 4; i++) {
      const a = (i * pi) / 2
      const wall = group(-Math.sin(a) * half, 0, -Math.cos(a) * half, a)
      box(wall, 0, top / 2, -0.06, demoSize, top, 0.12, '#142c64')
      box(wall, 0, 1.25, 0.01, demoSize, 2.5, 0.09, '#c28252')
      for (let j = 0; j < 3; j++)
        box(
          wall,
          0,
          2.88 - j * 0.135,
          0.07,
          demoSize,
          0.115,
          0.04,
          ['#ffbd32', '#f77621', '#c73826'][j]!,
        )
      box(wall, 0, 3.98, 0.06, demoSize, 0.25, 0.12, '#091631')
      wash(wall, 0, 3.81, 0.13, demoSize, 0.54, '#000318', 0.65, shade)
      if (i === 1 || i === 3) wallMap(wall, 1.5)
      for (let j = -4; j <= 4; j++) {
        if (i % 2 && j >= 0 && j <= 2) continue
        if (i === 2 && Math.abs(j) < 3) continue
        const x = j * 1.5
        let bucketKey = -1
        if (i !== 2 && sections.length) {
          const wx = wall.position.x + x * Math.cos(a)
          const wz = wall.position.z - x * Math.sin(a)
          let bestDist = Infinity
          sections.forEach((sec, secIdx) => {
            const d = Math.hypot(wx - sec.x, wz - sec.z)
            if (d < bestDist) {
              bestDist = d
              bucketKey = secIdx
            }
          })
        }
        let list = sectionBuckets.get(bucketKey)
        if (!list) {
          list = []
          sectionBuckets.set(bucketKey, list)
        }
        list.push({ wall, x })
      }
    }
    sectionBuckets.forEach((slotsForBucket, bucketKey) => {
      const source = bucketKey >= 0 ? (sections[bucketKey]?.ids ?? collection.order) : collection.order
      const posters = popularity.forSection(source, slotsForBucket.length)
      posters.forEach((posterId, idx) => {
        const slot = slotsForBucket[idx]
        if (slot && !behindPopcorn(slot.wall, slot.x)) wallPoster(slot.wall, slot.x, 1.48, posterId)
      })
    })
    // A suspended fascia above the shelves at the back of the store.
    const soffit = group(0, 0, -4.32)
    box(soffit, 0, 3.43, 0, demoSize, 1.38, 0.18, '#0a2050')
    box(soffit, 0, 4.03, 0.1, demoSize, 0.17, 0.24, '#081633')
    for (let i = 0; i < 3; i++)
      box(
        soffit,
        0,
        3.018 - i * 0.094,
        0.105,
        demoSize,
        0.076,
        0.05,
        ['#ffb52d', '#ef722d', '#dc352a'][i]!,
      )
    wash(soffit, 0, 3.52, 0.12, 6.5, 1.14, '#fb1267', 0.42, soft, true)
    wash(soffit, 0, 3.52, 0.14, 4.2, 0.81, 'white', 1, neon)
    const centerSource = collection.discovery ? collection.order.slice(0, 12) : featured
    const sorted = [...centerSource].sort((a, b) =>
      alphabetical(collection.items[a]?.title ?? '', collection.items[b]?.title ?? ''),
    )
    const center = fixtures[0]
    const rack = group(center.x, 0, center.z)
    shelf(rack, rackSize.width, 1.84, rackSize.depth)
    for (let row = 0; row < 2; row++) {
      const y = 1.065 - 0.751 * row
      plank(rack, y, 3.08, 0.76)
      sorted
        .slice(row * 6, row * 6 + 6)
        .forEach((id, i) => tape(rack, id, (i - 2.5) * 0.492, y + 0.003, 0.325))
    }
    header(rack, collection.label.toUpperCase(), 3.24, 0.35, 1.983, rackSize.headerDepth, true)
    for (const y of [0.315, 1.065]) {
      wash(rack, 0, y + 0.056, 0.329, 3.01, 0.11, '#06030c', 0.46, shade).rotation.z = pi
      wash(rack, 0, y + 0.634, 0.33, 3.01, 0.15, '#000112', 0.53, shade)
    }
    box(rack, 0, 1.798, 0.348, 3.04, 0.018, 0.074, gold)
    wash(rack, 0, 1.718, 0.351, 3.02, 0.16, '#000011', 0.48, shade)
    // The reverse of the island is stocked spine-out.
    const reverse = group(center.x, 0, center.z, pi)
    const spinePool = sorted.length ? sorted : featured
    for (const y of [0.314, 1.065]) {
      plank(reverse, y, 3.08, 0.76)
      for (let i = 0; i < 23; i++)
        tape(
          reverse,
          spinePool[Math.floor((i * spinePool.length) / 23)]!,
          (i - 11) * 0.128,
          y,
          0.358,
          true,
          0.9,
        )
    }
    plane(
      reverse,
      0,
      1.983,
      0.418,
      3.2,
      0.327,
      art.marquee(collection.discovery ? 'TRENDING PICKS' : 'STAFF PICKS', true),
    )
    const demoSectionRacks = plan.racks.slice(1)
    function section(
      x: number,
      z: number,
      a: number,
      label: string,
      ids: number[],
      closedBack: boolean,
      secIdx: number,
    ) {
      const pool = ids.length ? ids : spinePool
      const g = group(x, 0, z, a)
      shelf(g, sectionSize.width, 2.15, sectionSize.depth, closedBack)
      if (closedBack && secIdx === 0) endPanels(g, sectionSize, 2.15)
      for (let j = 0; j < 3; j++) {
        const y = 0.29 + 0.612 * j
        plank(g, y, 4.23, 0.925)
        let pos = -2.04
        for (let k = 0; pos < 1.99; k++) {
          const spine = j === 0 || (j === 1 && (k < 6 || k >= 13))
          const step = spine ? 0.116 : 0.37
          if (pos + step > 2.1) break
          const idx = Math.min(pool.length - 1, Math.floor(((pos + 2.04) / 4.14) * pool.length))
          tape(g, pool[idx]!, pos + step / 2, y, 0.42, spine, 0.786)
          pos += step
        }
      }
      header(g, label, 4.43, 0.36, 2.279, sectionSize.headerDepth)
      if (!closedBack) {
        const back = new T.Group()
        back.rotation.y = pi
        g.add(back)
        for (let j = 0; j < 3; j++) {
          const y = 0.29 + 0.612 * j
          plankTrim(back, y, 4.23, 0.925)
          for (let col = 0; col < 8; col++) {
            stockConcessionSlot(
              box,
              back,
              (col - 3.5) * 0.5,
              y,
              0.42,
              0.82,
              secIdx * 17 + j * 7 + col * 3,
              detailed,
            )
          }
        }
        const signTex = concessions[secIdx % concessions.length]!
        plane(back, 0, 2.279, sectionSize.headerDepth / 2 + 0.002, 4.43 - 0.032, 0.36 - 0.022, signTex)
      }
    }
    demoSectionRacks.forEach((rackSpec, idx) => {
      const sec = sections[idx]
      if (!sec) return
      const closedBack = hasPairedBack(rackSpec, demoSectionRacks, sectionSize.depth)
      section(
        rackSpec.x,
        rackSpec.z,
        rackSpec.angle,
        rackSpec.label.toUpperCase(),
        sec.ids,
        closedBack,
        idx,
      )
    })
    const desk = group(returnsDesk.x, 0, returnsDesk.z, pi)
    obstacle(desk, returnsDesk.width, returnsDesk.depth)
    blockers.push(box(desk, 0, 0.55, 0, returnsDesk.width, 1.1, returnsDesk.depth - 0.1, blue))
    blockers.push(box(desk, 0, 1.1, 0, returnsDesk.width + 0.08, 0.12, returnsDesk.depth + 0.02, oak))
    header(desk, 'RETURNS', 2.38, 0.45, 0.65, 1.22)
    for (const x of [-1.6, 1.6]) {
      blockers.push(box(desk, x, 1.45, 0, 0.7, 0.59, 0.68, '#bcb29b', plastic))
      box(desk, x, 1.45, 0.35, 0.56, 0.44, 0.06, ink, plastic)
      box(desk, x, 1.45, 0.383, 0.5, 0.382, 0.02, '#1c605f', plastic)
      box(desk, x, 1.19, 0.46, 0.72, 0.065, 0.27, '#d5cbb6')
    }
    stockReturnsCounter(desk)
    addClerk(desk)
    if (shared.brand.naturalWidth) {
      const logo = art.paint(640, 160, (c) => c.drawImage(shared.brand, 0, 0, 640, 160))
      wash(desk, 0, 2.42, returnsDesk.z - demoSize / 2 + 0.17, 3.4, 0.85, 'white', 1, logo)
    }
  }
  bakeStaticGeometry(scene)

  scene.position.set(offset.x, 0, offset.z)
  scene.updateMatrixWorld(true)
  return {
    scene,
    targets,
    clerkTargets,
    blockers,
    obstacles,
    ids: detailed ? [...new Set([...wallPosterIds, ...items.map((item) => item.id)])] : [],
  }
}

export function createStore(collection: Collection, brand: HTMLImageElement, redraw: () => void) {
  const scene = new T.Scene()
  const { floor } = collection
  scene.background = new T.Color('#28366b')
  scene.fog = new T.FogExp2('#283052', floor ? 0.105 : 0.042)
  const shared = surfaces(brand, collection.branding?.sign || collection.server)
  const popularity = createPopularityIndex(collection)
  const layout = new Layout()
  const initialDemo = floor ? undefined : demoLayout(collection)
  const sections = initialDemo?.sections ?? []
  const demoStyle: DemoFloorplanStyle = initialDemo?.style ?? 'classic'
  function room(index: number) {
    layout.extend(Math.max(1, floor?.count ?? 1))
    return layout.rooms[Math.max(0, Math.min(index, layout.rooms.length - 1))]!
  }
  function plan(index: number) {
    room(index)
    return floorPlan(layout, index, floor, sections, collection.label, demoStyle)
  }
  const retained = new WeakSet<T.Texture>([
    shared.soft,
    shared.shade,
    shared.oak,
    shared.ceiling,
    shared.neon,
    ...shared.concessions,
    shared.popcornSign,
  ])
  const parts = new Map<
    number,
    {
      part: ReturnType<typeof buildAisle>
      revision: number
      detailed: boolean
      last: boolean
      controller: AbortController
    }
  >()
  let targets: T.Mesh[] = [],
    clerkTargets: T.Mesh[] = [],
    blockers: T.Mesh[] = []
  let obstacles: ShopperObstacle[] = []
  function unload(i: number) {
    const entry = parts.get(i)!
    scene.remove(entry.part.scene)
    disposeGroup(entry.part.scene, retained)
    entry.controller.abort()
    parts.delete(i)
  }
  let center = 0
  function sync({ x, z }: T.Vector3) {
    const count = Math.max(1, floor?.count ?? 1)
    layout.extend(count)
    center = floor ? (layout.at(x, z) ?? center) : 0
    center = T.MathUtils.clamp(center, 0, count - 1)
    let changed = false
    for (const i of parts.keys()) {
      if (Math.abs(i - center) > 2 || i >= count) {
        unload(i)
        changed = true
      }
    }
    // Limit real covers to the current room and one neighbor, even at bends.
    const neighbors = [center - 1, center + 1].filter((i) => i >= 0 && i < count)
    function distance(i: number) {
      const r = layout.rooms[i]!
      return Math.hypot(x - r.x, z - r.z)
    }
    const closest = neighbors.sort((a, b) => distance(a) - distance(b))[0]
    for (let i = Math.max(0, center - 2); i <= Math.min(count - 1, center + 2); i++) {
      const old = parts.get(i)
      const offset = layout.rooms[i]!
      const detailed = i === center || (i === closest && distance(i) <= 8)
      const revision = floor?.revisions[i] ?? 0
      const last = i === count - 1
      if (old && old.revision === revision && old.detailed === detailed && old.last === last) continue
      const part = buildAisle(collection, shared, popularity, i, detailed, plan(i), sections, offset)
      const controller = new AbortController()
      if (detailed) {
        const ids = floor ? part.ids : collection.order
        for (const id of ids) {
          const pair = collection.tape(id)
          retained.add(pair.cover)
          retained.add(pair.spine)
        }
        collection.posters(ids, redraw, controller.signal)
      }
      // Register the replacement first so unchanged covers keep their textures.
      if (old) unload(i)
      parts.set(i, { part, revision, detailed, last, controller })
      scene.add(part.scene)
      changed = true
    }
    if (changed) {
      const loaded = [...parts.values()]
      targets = loaded.flatMap(({ part }) => part.targets)
      clerkTargets = loaded.flatMap(({ part }) => part.clerkTargets)
      blockers = loaded.flatMap(({ part }) => part.blockers)
      obstacles = loaded.flatMap(({ part }) => part.obstacles)
      redraw()
    }
    return center
  }
  const highlight = new T.Mesh(
    new RoundedBoxGeometry(1, 1, 1, 1, 0.03),
    new T.MeshBasicMaterial({ color: '#ffcf34', side: T.BackSide }),
  )
  highlight.visible = false
  scene.add(highlight)
  const ray = new T.Raycaster()
  function pick(camera: T.Camera, screen: T.Vector2) {
    ray.setFromCamera(screen, camera)
    const hit = ray.intersectObjects(targets, false)[0]
    if (!hit || hit.distance > 7.5) return
    const bar = ray.intersectObjects(blockers, false)[0]
    if (bar && bar.distance < hit.distance) return
    return hit.object as T.Mesh
  }
  function pickClerk(camera: T.Camera, screen: T.Vector2) {
    if (!clerkTargets.length) return false
    ray.setFromCamera(screen, camera)
    const hit = ray.intersectObjects(clerkTargets, false)[0]
    if (!hit || hit.distance > 7.5) return false
    const bar = ray.intersectObjects(blockers, false)[0]
    if (bar && bar.distance < hit.distance) return false
    return true
  }
  function highlightTape(tape?: T.Mesh) {
    highlight.visible = !!tape
    if (!tape) return
    tape.getWorldPosition(highlight.position)
    tape.getWorldQuaternion(highlight.quaternion)
    highlight.scale.copy(tape.scale).addScalar(0.029)
  }
  const moveScratch = new T.Vector3()
  const obstacleCenter = new T.Vector3()
  function move(position: T.Vector3, dx: number, dz: number) {
    position.x += dx
    position.z += dz
    if (!floor) {
      const limit = demoSize / 2 - 0.55
      position.x = T.MathUtils.clamp(position.x, -limit, limit)
      position.z = T.MathUtils.clamp(position.z, -limit, limit)
    }
    for (const { x, z, w, d, a } of obstacles) {
      obstacleCenter.set(x, 0, z)
      moveScratch.copy(position).sub(obstacleCenter).applyAxisAngle(up, -a)
      const ddx = w / 2 + 0.37 - Math.abs(moveScratch.x),
        ddz = d / 2 + 0.37 - Math.abs(moveScratch.z)
      if (ddx <= 0 || ddz <= 0) continue
      if (ddx < ddz) moveScratch.x += (moveScratch.x < 0 ? -1 : 1) * ddx
      else moveScratch.z += (moveScratch.z < 0 ? -1 : 1) * ddz
      moveScratch.applyAxisAngle(up, a)
      position.x = x + moveScratch.x
      position.z = z + moveScratch.z
    }
  }

  function setSign(text?: string) {
    const canvas = shared.neon.image as HTMLCanvasElement
    art.drawNeon(canvas.getContext('2d')!, text)
    shared.neon.needsUpdate = true
    redraw()
  }

  function dispose() {
    for (const index of parts.keys()) unload(index)
    disposeGroup(scene, retained)
    shared.neon.dispose()
  }
  const animate = shoppers(scene, shared.soft)
  return {
    scene,
    pick,
    pickClerk,
    highlightTape,
    move,
    dispose,
    setSign,
    room,
    plan,
    animate(dt: number, position: T.Vector3, show: boolean) {
      animate(dt, position, show, layout.rooms, center, floor?.count ?? 1, obstacles)
    },
    sync,
    find: (id: number) => targets.find((t) => !t.userData.poster && t.userData.id === id),
  }
}
