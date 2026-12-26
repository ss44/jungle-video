import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import * as art from './art'
import { shoppers } from './shoppers'
import { featured } from './catalog'

type Covers = Awaited<ReturnType<typeof art.loadCovers>>
type Paint = string | T.Texture
const pi = Math.PI
const ink = '#07132b',
  blue = '#153582',
  gold = '#ffb12c'
const cube = new T.BoxGeometry()
const flat = new T.PlaneGeometry()
const plastic = new RoundedBoxGeometry(1, 1, 1, 1, 0.028)
const up = new T.Vector3(0, 1, 0)
export function createStore(covers: Covers, server?: string, label?: string) {
  const scene = new T.Scene()
  scene.background = new T.Color('#28366b')
  scene.fog = new T.FogExp2('#283052', 0.042)
  const materials = new Map<Paint, T.MeshBasicMaterial>()
  const soft = art.fade(true),
    shade = art.fade(),
    oak = art.wood()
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
    obstacles.push({ x: g.position.x, z: g.position.z, w, d, a: g.rotation.y })
    shadow(g, w, d)
    wash(g, 0, 0.01, d / 2, w * 1.25, 0.72, '#00000a', 0.84).rotation.x = -pi / 2
  }
  const half = 7.2,
    top = 4.12
  plane(room, 0, 0, 0, 2 * half, 2 * half, art.carpet()).rotation.x = -pi / 2
  plane(room, 0, top, 0, 2 * half, 2 * half, art.ceiling()).rotation.x = pi / 2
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
  const neon = art.neon(server)
  for (let i = 0; i < 4; i++) {
    const a = (i * pi) / 2
    const wall = group(-Math.sin(a) * half, 0, -Math.cos(a) * half, a)
    box(wall, 0, top / 2, -0.06, 14.4, top, 0.12, '#142c64')
    box(wall, 0, 1.25, 0.01, 14.4, 2.5, 0.09, '#c28252')
    for (let j = 0; j < 3; j++)
      box(wall, 0, 2.88 - j * 0.135, 0.07, 14.4, 0.115, 0.04, ['#ffbd32', '#f77621', '#c73826'][j])
    box(wall, 0, 3.98, 0.06, 14.4, 0.25, 0.12, '#091631')
    wash(wall, 0, 3.81, 0.13, 14.4, 0.54, '#000318', 0.65, shade)
    for (let j = -4; j <= 4; j++) {
      if (i === 2 && Math.abs(j) < 3) continue
      const x = j * 1.5
      box(wall, x, 1.48, 0.09, 1.28, 1.88, 0.1, ink)
      plane(wall, x, 1.48, 0.141, 1.19, 1.785, covers[(j + 4 + i * 5) % covers.length].cover)
      wash(wall, x, 1.46, 0.143, 1.2, 1.8, '#000322', 0.36, shade).rotation.z = pi
    }
  }
  // A suspended fascia above the shelves at the back of the store.
  const soffit = group(0, 0, -4.32)
  box(soffit, 0, 3.43, 0, 14.4, 1.38, 0.18, '#0a2050')
  box(soffit, 0, 4.03, 0.1, 14.4, 0.17, 0.24, '#081633')
  for (let i = 0; i < 3; i++)
    box(soffit, 0, 3.018 - i * 0.094, 0.105, 14.4, 0.076, 0.05, ['#ffb52d', '#ef722d', '#dc352a'][i])
  wash(soffit, 0, 3.52, 0.12, 6.5, 1.14, '#fb1267', 0.42, soft, true)
  wash(soffit, 0, 3.52, 0.14, 4.2, 0.81, 'white', 1, neon)
  function tape(g: T.Group, id: number, x: number, y: number, z: number, spine = false, s = 1) {
    const w = (spine ? 0.133 : 0.432) * s,
      h = 0.649 * s,
      d = (spine ? 0.43 : 0.122) * s
    const body = box(g, x, y + h / 2, z - d / 2, w, h, d, '#141321', s === 1 ? plastic : cube)
    plane(
      g,
      x,
      y + h / 2,
      z + 0.001,
      w - 0.014 * s,
      h - 0.017 * s,
      spine ? covers[id].spine : covers[id].cover,
    )
    if (!spine) {
      for (const side of [-1, 1]) {
        const edge = plane(
          g,
          x + (side * w) / 2,
          y + h / 2,
          z - d / 2,
          d * 0.94,
          h * 0.965,
          covers[id].spine,
        )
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
    plane(g, 0, y, d / 2 + 0.002, w - 0.032, h - 0.022, art.marquee(label, large))
    box(g, 0, y + h / 2 - 0.004, 0, w - 0.018, 0.014, d - 0.01, '#5878be')
  }
  const rack = group(0, 0, -0.38)
  shelf(rack, 3.16, 1.84, 0.74)
  for (let row = 0; row < 2; row++) {
    const y = 1.065 - 0.751 * row
    plank(rack, y, 3.08, 0.76)
    ;(server ? covers.map((_, i) => i) : featured)
      .slice(row * 6, row * 6 + 6)
      .forEach((id, i) => tape(rack, id, (i - 2.5) * 0.492, y + 0.003, 0.325))
  }
  header(rack, label?.toUpperCase() || 'NEW RELEASES', 3.24, 0.35, 1.983, 0.83, true)
  for (const y of [0.315, 1.065]) {
    wash(rack, 0, y + 0.056, 0.329, 3.01, 0.11, '#06030c', 0.46, shade).rotation.z = pi
    wash(rack, 0, y + 0.634, 0.33, 3.01, 0.15, '#000112', 0.53, shade)
  }
  box(rack, 0, 1.798, 0.348, 3.04, 0.018, 0.074, gold)
  wash(rack, 0, 1.718, 0.351, 3.02, 0.16, '#000011', 0.48, shade)
  // The reverse of the island is stocked spine-out.
  const reverse = group(0, 0, -0.38, pi)
  for (const y of [0.314, 1.065]) {
    plank(reverse, y, 3.08, 0.76)
    for (let i = 0; i < 23; i++)
      tape(
        reverse,
        server ? (i + 12 + (y < 1 ? 23 : 0)) % covers.length : (i + (y < 1 ? 3 : 0)) % 12,
        (i - 11) * 0.128,
        y,
        0.358,
        true,
        0.9,
      )
  }
  plane(reverse, 0, 1.983, 0.418, 3.2, 0.327, art.marquee('STAFF PICKS', true))
  let shelfIndex = 0
  function section(x: number, z: number, a: number, label: string, ids: number[], hangingSign = false) {
    if (server) {
      const n = shelfIndex++
      label = 'ROW ' + (n + 1)
      ids = Array.from({ length: 6 }, (_, i) => (12 + n * 6 + i) % covers.length)
    }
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
        tape(g, ids[(k + j) % ids.length], pos + step / 2, y, 0.42, spine, 0.786)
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
  // Bake static geometry into one draw call per material. Keep the individual
  // case boxes and shelves for precise picking and occlusion tests.

  scene.updateMatrixWorld(true)
  const batches = new Map<T.MeshBasicMaterial, T.BufferGeometry[]>()
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || obj.material.transparent) return
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    geo.applyMatrix4(obj.matrixWorld)
    const normal = geo.attributes.normal
    const colors = new Float32Array(normal.count * 3)
    for (let i = 0; i < normal.count; i++) {
      const height = geo.attributes.position.getY(i)
      const amount =
        (1 - 0.61 * Math.abs(normal.getX(i)) - 0.58 * Math.max(0, -normal.getY(i))) *
        (0.46 + 0.54 * Math.min(1, height / 1.35))
      colors.fill(amount, i * 3, i * 3 + 3)
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    obj.material.vertexColors = true
    if (!batches.has(obj.material)) batches.set(obj.material, [])
    batches.get(obj.material)!.push(geo)
    obj.visible = false
  })
  batches.forEach((parts, mat) => scene.add(new T.Mesh(mergeGeometries(parts), mat)))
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
  function move(position: T.Vector3, dx: number, dz: number) {
    position.x = T.MathUtils.clamp(position.x + dx, -6.65, 6.65)
    position.z = T.MathUtils.clamp(position.z + dz, -6.65, 6.65)
    for (const { x, z, w, d, a } of obstacles) {
      const v = position
        .clone()
        .sub(new T.Vector3(x, 0, z))
        .applyAxisAngle(up, -a)
      const ddx = w / 2 + 0.37 - Math.abs(v.x),
        ddz = d / 2 + 0.37 - Math.abs(v.z)
      if (ddx <= 0 || ddz <= 0) continue
      if (ddx < ddz) v.x += Math.sign(v.x) * ddx
      else v.z += Math.sign(v.z) * ddz
      v.applyAxisAngle(up, a)
      position.x = x + v.x
      position.z = z + v.z
    }
  }
  function dispose() {
    const retained = new Set<T.Texture>(covers.flatMap((pair) => [pair.cover, pair.spine]))
    scene.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return
      if (obj.geometry !== cube && obj.geometry !== plastic && obj.geometry !== flat)
        obj.geometry.dispose()
      if (obj.material.map && !retained.has(obj.material.map)) obj.material.map.dispose()
      obj.material.dispose()
    })
    scene.clear()
  }
  return { scene, pick, highlightTape, move, dispose, animate: shoppers(scene) }
}
