import * as T from 'three'
import { fade } from './art'

// Each route follows a clear strip between the shelving and the end caps.
// A stop's last two fields are the facing angle and browsing time in seconds.
type Stop = [number, number, number, number]
export const routes: Stop[][] = [
  [
    [-2.74, -0.93, -1.57, 2.8],
    [-2.65, -3.8, -2.5, 1],
    [-1.55, -4.38, Math.PI, 4],
    [-2.85, -3.5, 0, 0],
    [-2.8, 2.8, -1.57, 3],
    [-2.75, 4.5, 0.6, 1],
    [-2.6, 1, Math.PI, 0],
  ],
  [
    [2.83, -1.65, 1.57, 4.5],
    [2.73, 1.7, 1.57, 1.5],
    [2.82, 4.56, -0.7, 3],
    [2.68, 1.2, Math.PI, 0],
    [2.63, -2.65, 1.57, 2],
    [2.65, -4.3, Math.PI, 3],
  ],
  [
    [0.7, -2.05, 0, 2],
    [-1.56, -1.78, 0, 3],
    [-0.55, -3.1, Math.PI, 0],
    [0.65, -4.42, Math.PI, 4],
    [1.8, -3.5, 0, 1],
    [1.55, -1.95, -0.4, 4],
  ],
]
export function shoppers(scene: T.Scene) {
  const people = new T.Group()
  scene.add(people)
  const key = new T.DirectionalLight('#fff0cf', 2)
  key.position.set(-4, 9, 5)
  people.add(key, new T.HemisphereLight('#fff4dd', '#9691bc', 1.65))
  const box = new T.BoxGeometry(),
    round = new T.SphereGeometry(1, 10, 8)
  const shadow = fade(true)
  const palette = new Map<string, T.MeshLambertMaterial>()
  function part(
    parent: T.Group,
    color: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    soft = false,
  ) {
    if (!palette.has(color)) palette.set(color, new T.MeshLambertMaterial({ color, flatShading: true }))
    const mesh = new T.Mesh(soft ? round : box, palette.get(color)!)
    mesh.position.set(x, y, z)
    mesh.scale.set(width, height, depth).multiplyScalar(soft ? 0.5 : 1)
    parent.add(mesh)
    return mesh
  }
  function joint(parent: T.Group, x: number, y: number, z: number) {
    const g = new T.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  const outfits = [
    ['#ba7656', '#241921', '#1bb4a0', '#34416d', '#ffbe46'],
    ['#f7bd92', '#763d2f', '#b53152', '#425888', '#fff4cf'],
    ['#865339', '#231831', '#f9b52f', '#233051', '#3182b8'],
  ] as const
  const heights = [1, 0.94, 1.05] as const
  function person(route: Stop[], index: number) {
    const [skin, hair, shirt, pants, accent] = outfits[index % outfits.length]!
    const start = route[0]!
    const root = joint(people, start[0], 0, start[1])
    const shade = new T.Mesh(
      new T.PlaneGeometry(0.99, 0.72),
      new T.MeshBasicMaterial({
        color: '#01051a',
        map: shadow,
        opacity: 0.88,
        transparent: true,
        depthWrite: false,
      }),
    )
    shade.rotation.x = -Math.PI / 2
    shade.position.y = 0.015
    root.add(shade)
    const body = joint(root, 0, 0, 0)
    body.scale.setScalar(heights[index % heights.length]!)
    part(body, pants, 0, 0.819, 0, 0.388, 0.19, 0.242)
    part(body, shirt, 0, 1.136, 0, 0.432, 0.505, 0.276)
    part(body, shirt, 0, 1.36, 0, 0.478, 0.161, 0.307, true)
    part(body, accent, 0, 1.24, 0, 0.437, 0.066, 0.279)
    part(body, accent, 0, 0.907, 0, 0.44, 0.034, 0.285)
    part(body, skin, 0, 1.421, 0, 0.155, 0.122, 0.156)
    const head = joint(body, 0, 1.61, 0)
    part(head, skin, 0, 0, 0, 0.354, 0.416, 0.353, true)
    part(head, hair, 0, 0.086, -0.043, 0.389, 0.336, 0.387, true)
    part(head, hair, 0, 0.117, 0.092, 0.351, 0.156, 0.186, true)
    for (const s of [-1, 1]) {
      part(head, skin, s * 0.168, -0.014, 0.006, 0.063, 0.096, 0.054, true)
      part(head, '#201722', s * 0.071, 0.01, 0.161, 0.026, 0.038, 0.017, true)
    }
    part(head, skin, 0, -0.031, 0.172, 0.048, 0.049, 0.051, true)
    part(head, '#7d413a', 0, -0.087, 0.158, 0.055, 0.01, 0.01)
    if (index === 1) {
      part(head, hair, 0, 0.17, -0.182, 0.185, 0.185, 0.193, true)
      part(head, hair, 0, 0.015, -0.222, 0.162, 0.337, 0.135, true)
      part(head, accent, 0, 0.137, -0.205, 0.17, 0.045, 0.14)
    } else {
      part(head, accent, 0, 0.176, -0.006, 0.413, 0.193, 0.38, true)
      part(head, accent, 0, 0.128, 0.156, 0.355, 0.038, 0.263)
    }
    const legs: T.Group[] = [],
      arms: T.Group[] = [],
      knees: T.Group[] = []
    for (const s of [-1, 1]) {
      const leg = joint(body, s * 0.107, 0.799, 0)
      part(leg, pants, 0, -0.179, 0, 0.164, 0.394, 0.21)
      const knee = joint(leg, 0, -0.36, 0)
      part(knee, pants, 0, -0.184, 0, 0.151, 0.381, 0.186)
      part(knee, '#e8dfc9', 0, -0.375, 0.041, 0.166, 0.113, 0.281)
      part(knee, '#20233b', 0, -0.418, 0.041, 0.172, 0.036, 0.285)
      const arm = joint(body, s * 0.27, 1.334, 0)
      part(arm, shirt, 0, -0.084, 0, 0.159, 0.256, 0.224, true)
      part(arm, shirt, 0, -0.208, 0, 0.145, 0.224, 0.18)
      const elbow = joint(arm, 0, -0.306, 0)
      elbow.rotation.x = -0.19
      part(elbow, skin, 0, -0.1, 0, 0.103, 0.232, 0.114)
      part(elbow, skin, 0, -0.235, 0, 0.122, 0.148, 0.134, true)
      if (s === 1) {
        part(elbow, '#171631', 0, -0.281, 0.086, 0.055, 0.25, 0.15)
        part(elbow, accent, 0.029, -0.281, 0.086, 0.004, 0.222, 0.13)
      }
      legs.push(leg)
      arms.push(arm)
      knees.push(knee)
    }
    let stop = 0,
      wait = start[3],
      stride = 0,
      speed = 0
    root.rotation.y = start[2]
    return (dt: number, camera: T.Vector3) => {
      const near = Math.hypot(camera.x - root.position.x, camera.z - root.position.z)
      root.visible = near > 0.88
      const [x, z, look] = route[stop]!
      const dx = x - root.position.x,
        dz = z - root.position.z,
        d = Math.hypot(dx, dz)
      const walking = d > 0.01
      const goal = walking ? Math.atan2(dx, dz) : look
      const turn = goal - root.rotation.y
      root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 5)
      speed = T.MathUtils.damp(speed, walking ? 1 : 0, 9, dt)
      if (walking) {
        const step = Math.min(d, dt * (0.74 + index * 0.045))
        root.position.x += (dx / d) * step
        root.position.z += (dz / d) * step
        stride += step * 5.65
      } else if ((wait -= dt) <= 0) {
        stop = (stop + 1) % route.length
        wait = route[stop]![3]
      }
      const swing = Math.sin(stride) * speed
      body.position.y = 0.026 * Math.abs(swing)
      head.rotation.y = (1 - speed) * Math.sin(wait * 1.65) * 0.26
      head.rotation.x = (1 - speed) * 0.16
      for (let i = 0; i < 2; i++) {
        const f = i === 0 ? swing : -swing
        legs[i]!.rotation.x = f * 0.39
        knees[i]!.rotation.x = Math.max(0, -f) * 0.29
        arms[i]!.rotation.x = -0.31 * f - (i === 1 ? 0.34 * (1 - speed) : 0)
      }
    }
  }
  const actors = routes.map(person)
  return (dt: number, camera: T.Vector3, show: boolean) => {
    people.visible = show
    if (show) actors.forEach((step) => step(dt, camera))
  }
}
