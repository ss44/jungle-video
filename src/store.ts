import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import * as art from './art'
import { shoppers } from './shoppers'
import { featured } from './catalog'
import type { Collection } from './collection'
import { fixtures, genre, mediaLabel, plankBaseY, rowHeight, spacing, shelfNames } from './floor'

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
      carpet: T.CanvasTexture
      ceiling: T.CanvasTexture
    }
  | undefined

function surfaces(server?: string) {
  cachedSurfaces ??= {
    soft: art.fade(true),
    shade: art.fade(),
    oak: art.wood(),
    carpet: art.carpet(),
    ceiling: art.ceiling(),
  }
  return {
    ...cachedSurfaces,
    neon: art.neon(server),
  }
}

function bakeStaticGeometry(scene: T.Group) {
  // Bake static geometry into one draw call per material. Keep the individual
  // case boxes and shelves for precise picking and occlusion tests.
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

function buildAisle(
  collection: Collection,
  shared: ReturnType<typeof surfaces>,
  index: number,
  detailed: boolean,
) {
  const scene = new T.Group()
  const { soft, shade, oak, neon, carpet, ceiling } = shared
  const materials = new Map<Paint, T.MeshBasicMaterial>()
  const offset = index * spacing
  const targets: T.Mesh[] = []
  const blockers: T.Mesh[] = []
  const obstacles: { x: number; z: number; w: number; d: number; a: number }[] = []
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
    obstacles.push({ x: offset + g.position.x, z: g.position.z, w, d, a: g.rotation.y })
    shadow(g, w, d)
    wash(g, 0, 0.01, d / 2, w * 1.25, 0.72, '#00000a', 0.84).rotation.x = -pi / 2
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
  function shelf(g: T.Group, w: number, h: number, d: number) {
    obstacle(g, w, d)
    blockers.push(box(g, 0, h / 2, 0, w - 0.04, h, 0.065, '#100f19'))
    blockers.push(box(g, 0, 0.141, 0, w, 0.28, d, blue))
    box(g, 0, 0.06, 0, w + 0.01, 0.12, d + 0.015, ink)
    for (const side of [-1, 1]) {
      blockers.push(box(g, side * (w / 2 - 0.041), h / 2, 0, 0.082, h, d, oak))
      box(g, side * (w / 2 - 0.041), h / 2, d / 2, 0.087, h, 0.036, '#df9152')
      box(g, side * (w / 2 - 0.041), h / 2, d / 2 + 0.02, 0.057, h, 0.006, '#a75f34')
    }
  }
  function plank(g: T.Group, y: number, w: number, d: number) {
    blockers.push(box(g, 0, y - 0.038, 0, w, 0.076, d, oak))
    box(g, 0, y - 0.037, d / 2, w, 0.076, 0.04, '#783912')
    box(g, 0, y - 0.025, d / 2 + 0.022, w, 0.047, 0.009, oak)
    box(g, 0, y - 0.008, d / 2 + 0.027, w, 0.01, 0.004, '#e9a567')
    wash(g, 0, y - 0.155, d / 2 + 0.03, w - 0.13, 0.156, '#08020c', 0.54, shade)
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

  const floor = collection.floor
  const items = floor?.contents(index) ?? []
  if (floor) {
    const half = spacing / 2
    const top = 4.12
    plane(room, 0, 0, 0, spacing, 12, carpet).rotation.x = -pi / 2
    plane(room, 0, top, 0, spacing, 12, ceiling).rotation.x = pi / 2
    for (const x of [-3.2, 0, 3.2]) {
      for (const z of [-3, 1.2, 4.4]) {
        box(room, x, top - 0.07, z, 1, 0.08, 2, '#fffdea')
        if (detailed) {
          wash(room, x, top - 0.12, z, 3.5, 4.45, '#ffdeb4', 0.66, soft, true).rotation.x = pi / 2
          wash(room, x, 0.002, z, 5.6, 6.2, '#ffeada', 0.095, soft, true).rotation.x = -pi / 2
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      if ((i === 1 && index > 0) || (i === 3 && index < floor.count - 1)) continue
      const angle = (i * pi) / 2
      const wall = group(-Math.sin(angle) * half, 0, -Math.cos(angle) * 6, angle)
      const w = i % 2 ? 12 : spacing
      box(wall, 0, top / 2, -0.06, w, top, 0.12, '#142c64')
      box(wall, 0, 1.25, 0.01, w, 2.5, 0.09, '#a96540')
      for (let j = 0; j < 3; j++)
        box(wall, 0, 2.88 - j * 0.135, 0.07, w, 0.115, 0.04, ['#ffbd32', '#f77621', '#c73826'][j]!)
      if (!i) {
        wash(wall, 0, 3.5, 0.13, 6.5, 1.14, '#fb1267', 0.42, soft, true)
        wash(wall, 0, 3.5, 0.14, 5, 0.96, 'white', 1, neon)
      }
      if (i === 2 && detailed) header(wall, collection.label.toUpperCase(), 4.3, 0.48, 2.1, 0.18, true)
    }
    const slots = items.map((item) => ({ item, ...floor.locate(item.id) }))
    fixtures.forEach(({ x, z, angle }, side) => {
      const cases = slots.filter((slot) => slot.shelf === side)
      if (!cases.length) return
      const rack = group(x, 0, z, angle)
      const rows = side ? floor.sideRows : 2
      const height = 1.84 + (rows - 2) * rowHeight
      shelf(rack, 3.16, height, 0.74)
      for (let row = 0; row < rows; row++) plank(rack, plankBaseY + row * rowHeight, 3.08, 0.76)
      for (const slot of cases) tape(rack, slot.item.id, slot.x, slot.y, 0.325)
      const caseItems = cases.map((slot) => slot.item)
      const name = genre(caseItems)
      const sign = side
        ? shelfNames[side]! + ' · ' + name
        : index + 1 + ' · ' + mediaLabel(caseItems) + ' · ' + name
      if (detailed) header(rack, sign.toUpperCase(), 3.24, 0.35, height + 0.143, 0.83, true)
      else box(rack, 0, height + 0.143, 0, 3.24, 0.35, 0.83, blue)
      box(rack, 0, height - 0.042, 0.348, 3.04, 0.018, 0.074, gold)
    })
  } else {
    const half = 7.2,
      top = 4.12
    plane(room, 0, 0, 0, 2 * half, 2 * half, carpet).rotation.x = -pi / 2
    plane(room, 0, top, 0, 2 * half, 2 * half, ceiling).rotation.x = pi / 2
    for (const x of [-4.8, -2.4, 0, 2.4, 4.8]) {
      for (const z of [-5.2, -2.9, 1.2, 5.2]) {
        if (z === -2.9 && Math.abs(x) > 3) continue
        box(room, x, top - 0.04, z, 1.05, 0.07, 2.13, '#777377')
        box(room, x, top - 0.083, z, 0.96, 0.025, 2.01, '#fffdea')
        box(room, x, top - 0.1, z, 0.025, 0.01, 2.02, '#eae1c4')
        wash(room, x, top - 0.12, z, 3.5, 4.45, '#ffdeb4', 0.66, soft, true).rotation.x = pi / 2
        wash(room, x, 0.002, z, 5.6, 6.2, '#ffeada', 0.095, soft, true).rotation.x = -pi / 2
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * pi) / 2
      const wall = group(-Math.sin(a) * half, 0, -Math.cos(a) * half, a)
      box(wall, 0, top / 2, -0.06, 14.4, top, 0.12, '#142c64')
      box(wall, 0, 1.25, 0.01, 14.4, 2.5, 0.09, '#c28252')
      for (let j = 0; j < 3; j++)
        box(wall, 0, 2.88 - j * 0.135, 0.07, 14.4, 0.115, 0.04, ['#ffbd32', '#f77621', '#c73826'][j]!)
      box(wall, 0, 3.98, 0.06, 14.4, 0.25, 0.12, '#091631')
      wash(wall, 0, 3.81, 0.13, 14.4, 0.54, '#000318', 0.65, shade)
      for (let j = -4; j <= 4; j++) {
        if (i === 2 && Math.abs(j) < 3) continue
        const x = j * 1.5
        box(wall, x, 1.48, 0.09, 1.28, 1.88, 0.1, ink)
        const posterId =
          collection.order[(j + 4 + i * 5) % Math.max(1, collection.order.length)] ?? 0
        plane(wall, x, 1.48, 0.141, 1.19, 1.785, collection.tape(posterId).cover)
        wash(wall, x, 1.46, 0.143, 1.2, 1.8, '#000322', 0.36, shade).rotation.z = pi
      }
    }
    // A suspended fascia above the shelves at the back of the store.
    const soffit = group(0, 0, -4.32)
    box(soffit, 0, 3.43, 0, 14.4, 1.38, 0.18, '#0a2050')
    box(soffit, 0, 4.03, 0.1, 14.4, 0.17, 0.24, '#081633')
    for (let i = 0; i < 3; i++)
      box(soffit, 0, 3.018 - i * 0.094, 0.105, 14.4, 0.076, 0.05, ['#ffb52d', '#ef722d', '#dc352a'][i]!)
    wash(soffit, 0, 3.52, 0.12, 6.5, 1.14, '#fb1267', 0.42, soft, true)
    wash(soffit, 0, 3.52, 0.14, 4.2, 0.81, 'white', 1, neon)
    const centerIds = collection.discovery
      ? collection.order.slice(0, 12)
      : featured
    const rack = group(0, 0, -0.38)
    shelf(rack, 3.16, 1.84, 0.74)
    for (let row = 0; row < 2; row++) {
      const y = 1.065 - 0.751 * row
      plank(rack, y, 3.08, 0.76)
      centerIds
        .slice(row * 6, row * 6 + 6)
        .forEach((id, i) => tape(rack, id, (i - 2.5) * 0.492, y + 0.003, 0.325))
    }
    header(rack, collection.label.toUpperCase(), 3.24, 0.35, 1.983, 0.83, true)
    for (const y of [0.315, 1.065]) {
      wash(rack, 0, y + 0.056, 0.329, 3.01, 0.11, '#06030c', 0.46, shade).rotation.z = pi
      wash(rack, 0, y + 0.634, 0.33, 3.01, 0.15, '#000112', 0.53, shade)
    }
    box(rack, 0, 1.798, 0.348, 3.04, 0.018, 0.074, gold)
    wash(rack, 0, 1.718, 0.351, 3.02, 0.16, '#000011', 0.48, shade)
    // The reverse of the island is stocked spine-out.
    const reverse = group(0, 0, -0.38, pi)
    const spinePool = collection.order.length ? collection.order : featured
    for (const y of [0.314, 1.065]) {
      plank(reverse, y, 3.08, 0.76)
      for (let i = 0; i < 23; i++)
        tape(
          reverse,
          spinePool[(i + (y < 1 ? 3 : 0)) % spinePool.length]!,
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
    function section(
      x: number,
      z: number,
      a: number,
      label: string,
      ids: number[],
      hangingSign = false,
    ) {
      const pool = ids.length ? ids : spinePool
      const g = group(x, 0, z, a)
      shelf(g, 4.34, 2.15, 0.91)
      for (let j = 0; j < 3; j++) {
        const y = 0.29 + 0.612 * j
        plank(g, y, 4.23, 0.925)
        let pos = -2.04
        for (let k = 0; pos < 1.99; k++) {
          const spine = j === 0 || (j === 1 && (k < 6 || k >= 13))
          const step = spine ? 0.116 : 0.37
          if (pos + step > 2.1) break
          tape(g, pool[(k + j) % pool.length]!, pos + step / 2, y, 0.42, spine, 0.786)
          pos += step
        }
      }
      if (hangingSign) {
        box(g, 0, 2.16, 0, 4.44, 0.18, 0.98, blue)
        box(g, 0, 2.184, 0.495, 4.44, 0.026, 0.014, gold)
        const sign = group(Math.sign(x) * 2.92, 0, -1.4, -Math.sign(x) * 0.19)
        for (const b of [-0.57, 0.57]) box(sign, b, 3.5, 0, 0.016, 1.25, 0.016, ink)
        header(sign, label, 1.55, 0.365, 2.712, 0.094)
      } else header(g, label, 4.43, 0.36, 2.279, 0.98)
    }
    if (collection.discovery) {
      const comingSoonIds = collection.order.filter((id) => {
        const item = collection.items[id]
        return item && 'category' in item && item.category === 'coming-soon'
      })
      const trendingIds = collection.order.filter((id) => {
        const item = collection.items[id]
        return item && 'category' in item && item.category === 'trending'
      })
      const showIds = trendingIds.filter((id) => {
        const item = collection.items[id]
        return item && 'mediaType' in item && item.mediaType === 'show'
      })
      const movieIds = trendingIds.filter((id) => {
        const item = collection.items[id]
        return item && 'mediaType' in item && item.mediaType === 'movie'
      })
      const byGenre = (pattern: RegExp) =>
        collection.order.filter((id) => pattern.test(collection.items[id]?.genre ?? ''))
      section(-4.1, -1.26, 1.51, 'COMING SOON', comingSoonIds, true)
      section(4.1, -1.26, -1.51, 'TRENDING TV', showIds, true)
      section(-4.3, 4.05, 1.57, 'SCI-FI & HORROR', byGenre(/sci-fi|horror|thriller/i))
      section(4.3, 4.05, -1.57, 'TRENDING MOVIES', movieIds)
      section(-2.7, -5.9, 0, 'ADVENTURE', byGenre(/adventure|action|fantasy/i))
      section(2.7, -5.9, 0, 'DRAMA & COMEDY', byGenre(/drama|comedy|family/i))
    } else {
      for (const side of [-1, 1]) {
        const a = -side * 1.51
        section(
          side * 4.1,
          -1.26,
          a,
          side < 0 ? 'ACTION' : 'COMEDY',
          side < 0 ? [6, 9, 0, 1] : [10, 3, 5],
          true,
        )
        section(
          side * 4.3,
          4.05,
          -side * 1.57,
          side < 0 ? 'SCI-FI' : 'HORROR',
          side < 0 ? [2, 11, 9] : [4, 8, 1],
        )
      }
      section(-2.7, -5.9, 0, 'ADVENTURE', [1, 5, 11, 6])
      section(2.7, -5.9, 0, 'DRAMA', [7, 0, 3])
    }
    const desk = group(0, 0, 6.26, pi)
    obstacle(desk, 5, 1.3)
    box(desk, 0, 0.55, 0, 5, 1.1, 1.2, blue)
    box(desk, 0, 1.1, 0, 5.08, 0.12, 1.32, oak)
    header(desk, 'RETURNS', 2.38, 0.45, 0.65, 1.22)
    for (const x of [-1.6, 1.6]) {
      box(desk, x, 1.45, 0, 0.7, 0.59, 0.68, '#bcb29b', plastic)
      box(desk, x, 1.45, 0.35, 0.56, 0.44, 0.06, ink, plastic)
      box(desk, x, 1.45, 0.383, 0.5, 0.382, 0.02, '#1c605f', plastic)
      box(desk, x, 1.19, 0.46, 0.72, 0.065, 0.27, '#d5cbb6')
    }
    const logo = art.paint(1024, 300, (c) => {
      c.translate(512, 150)
      c.transform(1, 0, -0.16, 1, 0, 0)
      c.font = '230px Anton'
      c.textBaseline = 'middle'
      c.textAlign = 'right'
      c.fillStyle = '#fffbdf'
      c.fillText('AISLE', 104, 20)
      c.textAlign = 'left'
      c.fillStyle = '#ffbc31'
      c.fillText('95', 130, 20)
    })
    wash(desk, 0, 2.13, -0.82, 3.4, 0.99, 'white', 1, logo)
  }
  bakeStaticGeometry(scene)

  scene.position.x = offset
  scene.updateMatrixWorld(true)
  return { scene, targets, blockers, obstacles, ids: detailed ? items.map((item) => item.id) : [] }
}

export function createStore(collection: Collection, redraw: () => void) {
  const scene = new T.Scene()
  const { floor } = collection
  scene.background = new T.Color('#28366b')
  scene.fog = new T.FogExp2('#283052', floor ? 0.105 : 0.042)
  const shared = surfaces(collection.branding?.sign || collection.server)
  const retained = new WeakSet<T.Texture>(Object.values(shared))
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
    blockers: T.Mesh[] = []
  let obstacles: ReturnType<typeof buildAisle>['obstacles'] = []
  function unload(i: number) {
    const entry = parts.get(i)!
    scene.remove(entry.part.scene)
    disposeGroup(entry.part.scene, retained)
    entry.controller.abort()
    parts.delete(i)
  }
  function sync(x: number) {
    const count = Math.max(1, floor?.count ?? 1)
    const center = T.MathUtils.clamp(Math.round(x / spacing), 0, count - 1)
    let changed = false
    for (const i of parts.keys()) {
      if (Math.abs(i - center) > 2 || i >= count) {
        unload(i)
        changed = true
      }
    }
    // At most five aisles exist at a time. The two nearest can use real
    // cover art while the others use batched, solid-color cases in the fog.
    for (let i = Math.max(0, center - 2); i <= Math.min(count - 1, center + 2); i++) {
      const old = parts.get(i)
      const detailed = !floor || Math.abs(x - i * spacing) <= 7
      const revision = floor?.revisions[i] ?? 0
      const last = i === count - 1
      if (old && old.revision === revision && old.detailed === detailed && old.last === last) continue
      const part = buildAisle(collection, shared, i, detailed)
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
    const edge = spacing / 2 - 0.45
    const right = (Math.max(1, floor?.count ?? 1) - 1) * spacing + edge
    const depth = floor ? 5.55 : 6.65
    position.x = T.MathUtils.clamp(position.x + dx, floor ? -edge : -6.65, floor ? right : 6.65)
    position.z = T.MathUtils.clamp(position.z + dz, -depth, depth)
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
  return {
    scene,
    pick,
    highlightTape,
    move,
    dispose,
    setSign,
    animate: shoppers(scene),
    sync,
    find: (id: number) => targets.find((t) => t.userData.id === id),
  }
}
