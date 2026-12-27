import { batchJoints } from './batches'
import * as T from 'three'
import { resolveShopperPosition, type Room, type ShopperObstacle } from './layout'
export type { ShopperObstacle }

// Base stops follow clear walkways; at runtime shoppers dynamically steer
// around generated shelves, each other, and close-range camera positions.
type Stop = [number, number, number, number]
export const routes: Stop[][] = [
  [
    [-2.45, -0.93, -1.57, 2.8],
    [-2.35, -3.8, -2.5, 1],
    [-1.55, -4.38, Math.PI, 4],
    [-2.5, -3.5, 0, 0],
    [-2.45, 2.8, -1.57, 3],
    [-2.35, 4.3, 0.6, 1],
    [-2.35, 1, Math.PI, 0],
  ],
  [
    [2.45, -1.65, 1.57, 4.5],
    [2.35, 1.7, 1.57, 1.5],
    [2.45, 4.3, -0.7, 3],
    [2.35, 1.2, Math.PI, 0],
    [2.35, -2.65, 1.57, 2],
    [2.35, -4.2, Math.PI, 3],
  ],
  [
    [0.7, -2.05, 0, 2],
    [-1.56, -1.78, 0, 3],
    [-0.55, -3.1, Math.PI, 0],
    [0.65, -4.35, Math.PI, 4],
    [1.8, -3.5, 0, 1],
    [1.55, -1.95, -0.4, 4],
  ],
]

type ActorState = {
  room: Room | undefined
  worldX: number
  worldZ: number
  vx: number
  vz: number
  plan: (camera: T.Vector3, room: Room | undefined) => void
  step: (dt: number, obstacles: ShopperObstacle[], peers: ActorState[]) => void
}

const shopperClearance = 1.15
const lookAhead = 0.8
const retreatOffsets = [0, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2]

function shopperInPath(actor: ActorState, vx: number, vz: number, peers: ActorState[]) {
  return peers.some((peer) => {
    if (peer === actor || peer.room !== actor.room) return false
    const dx = peer.worldX - actor.worldX
    const dz = peer.worldZ - actor.worldZ
    if (dx * vx + dz * vz <= 0) return false

    // Project both shoppers forward and test their closest approach.
    const relativeX = vx - peer.vx
    const relativeZ = vz - peer.vz
    const closing = dx * relativeX + dz * relativeZ
    if (closing <= 0) return false
    const time = Math.min(lookAhead, closing / (relativeX ** 2 + relativeZ ** 2))
    return (dx - relativeX * time) ** 2 + (dz - relativeZ * time) ** 2 < shopperClearance ** 2
  })
}

function angleTo(from: number, to: number) {
  const turn = to - from
  return Math.atan2(Math.sin(turn), Math.cos(turn))
}

export function shoppers(scene: T.Scene, shadow: T.Texture) {
  const people = new T.Group()
  scene.add(people)
  const key = new T.DirectionalLight('#fff0cf', 2)
  key.position.set(-4, 9, 5)
  people.add(key, new T.HemisphereLight('#fff4dd', '#9691bc', 1.65))
  const box = new T.BoxGeometry(),
    round = new T.SphereGeometry(1, 10, 8)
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
  const cast = [
    ['pilot', '#ba7656', '#241921', '#efe6d8', '#36506b', '#e94437'],
    ['detective', '#f7bd92', '#763d2f', '#c89159', '#353252', '#522739'],
    ['alien', '#9ae7b0', '#397068', '#784baf', '#233051', '#f9b52f'],
    ['diver', '#865339', '#231831', '#13798e', '#151b34', '#ffb926'],
    ['cowboy', '#d89c76', '#482531', '#3476a6', '#382738', '#d24b37'],
    ['director', '#a86850', '#251a24', '#363046', '#242943', '#f0486c'],
  ] as const
  const heights = [1, 0.94, 1.05] as const
  const first = Math.floor(Math.random() * cast.length)

  function person(route: Stop[], index: number): ActorState {
    const [role, skin, hair, shirt, pants, accent] = cast[(first + 2 * index) % cast.length]!
    const start = route[0]!
    const zone = joint(people, 0, 0, 0)
    const root = joint(zone, start[0], 0, start[1])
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
    // Costumes from the store's imaginary sci-fi, mystery and adventure films.
    if (role === 'pilot') {
      part(head, shirt, 0, 0.035, -0.035, 0.5, 0.57, 0.51, true)
      part(head, '#132945', 0, 0.025, 0.108, 0.48, 0.38, 0.36, true)
      part(head, '#75c9e4', -0.056, 0.108, 0.26, 0.134, 0.03, 0.025)
      part(body, '#64798e', 0, 1.2, -0.2, 0.33, 0.46, 0.18)
      for (const s of [-1, 1]) part(head, accent, s * 0.24, 0, 0, 0.046, 0.17, 0.16)
    } else if (role === 'alien') {
      for (const s of [-1, 1]) {
        part(head, skin, s * 0.118, 0.28, 0, 0.025, 0.22, 0.025).rotation.z = -s * 0.3
        part(head, accent, s * 0.15, 0.39, 0, 0.09, 0.09, 0.09, true)
        part(head, '#142131', s * 0.083, 0.01, 0.155, 0.093, 0.119, 0.05, true)
      }
    } else if (role === 'diver') {
      part(head, accent, 0, 0.018, 0, 0.407, 0.058, 0.47)
      part(head, '#14203a', 0, 0.018, 0.17, 0.34, 0.148, 0.08)
      part(head, '#61c6d2', 0, 0.018, 0.21, 0.29, 0.093, 0.02)
      part(head, accent, 0.218, 0.135, 0.13, 0.044, 0.44, 0.044)
      part(body, '#dfb444', 0, 1.18, -0.23, 0.23, 0.64, 0.23, true)
    } else if (role === 'director') {
      part(head, '#101527', 0, 0.19, 0, 0.438, 0.187, 0.409, true)
      part(head, '#101527', 0, 0.131, 0.18, 0.346, 0.034, 0.26)
      for (const s of [-1, 1]) part(head, accent, s * 0.204, 0, 0, 0.103, 0.201, 0.19, true)
      part(head, '#101527', 0.155, -0.056, 0.115, 0.027, 0.027, 0.25)
      part(body, '#fff6da', 0.093, 1.17, 0.15, 0.13, 0.162, 0.021)
    } else {
      const western = role === 'cowboy'
      const felt = western ? '#fff0c1' : '#393046'
      part(head, felt, 0, 0.136, 0, western ? 0.715 : 0.59, 0.06, 0.58, true)
      part(head, felt, 0, 0.223, 0, 0.41, 0.25, 0.42, true)
      part(head, accent, 0, 0.186, 0, 0.42, 0.078, 0.44, true)
      part(body, accent, 0, 1.394, 0, 0.36, 0.103, 0.32)
      part(body, accent, 0, 1.314, 0.165, 0.13, 0.13, 0.02).rotation.z = Math.PI / 4
      if (!western) part(body, shirt, 0, 0.862, 0, 0.46, 0.43, 0.32)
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
      retreatTime = 0,
      retreatAngle = 0,
      pivot = false,
      stride = 0,
      speed = 0,
      browsePhase = index * 1.7,
      inspectMode = index % 2 === 0
    root.rotation.y = start[2]
    const scratchPos = { x: 0, z: 0 }
    const moveRate = 0.72 + index * 0.05
    let look = start[2]

    function nextStop() {
      stop = (stop + 1) % route.length
      wait = route[stop]![3] + ((index * 0.5) % 1.4)
      inspectMode = !inspectMode
    }

    function retreat(angle: number, turnFirst: boolean) {
      if (retreatTime <= 0) nextStop()
      retreatAngle = angle
      retreatTime = 1.1
      pivot = turnFirst
    }

    const state: ActorState = {
      room: undefined,
      worldX: start[0],
      worldZ: start[1],
      vx: 0,
      vz: 0,
      plan(camera, room) {
        zone.visible = !!room
        state.vx = state.vz = 0
        if (state.room !== room) {
          retreatTime = 0
          pivot = false
        }
        state.room = room
        if (!room) return
        zone.position.set(room.x, 0, room.z)

        // Generate a room-aware target near generated racks or fallback base route.
        const currentStop = route[stop]!
        let tx = currentStop[0],
          tz = currentStop[1]
        look = currentStop[2]
        const rackTarget = room.racks[stop % room.racks.length]
        if (rackTarget && stop % 2 === 0) {
          const standDist = 1.45
          tx = T.MathUtils.clamp(rackTarget.x + Math.sin(rackTarget.angle) * standDist, -3.5, 3.5)
          tz = T.MathUtils.clamp(rackTarget.z + Math.cos(rackTarget.angle) * standDist, -4.6, 4.6)
          look = rackTarget.angle + Math.PI
        }

        const dx = tx - root.position.x,
          dz = tz - root.position.z,
          d = Math.hypot(dx, dz)
        state.worldX = room.x + root.position.x
        state.worldZ = room.z + root.position.z
        const camDx = state.worldX - camera.x,
          camDz = state.worldZ - camera.z,
          camDist = Math.hypot(camDx, camDz)

        // Close-range camera avoidance: smoothly step aside before hiding if very close.
        root.visible = camDist > 0.92
        let avoidX = 0,
          avoidZ = 0
        if (camDist > 0.01 && camDist < 1.85) {
          const push = ((1.85 - camDist) / 1.85) * 0.95
          avoidX += (camDx / camDist) * push
          avoidZ += (camDz / camDist) * push
        }
        if (pivot && Math.abs(angleTo(root.rotation.y, retreatAngle)) > Math.PI / 4) return
        let vx = avoidX,
          vz = avoidZ
        if (retreatTime > 0) {
          vx += Math.sin(retreatAngle) * moveRate
          vz += Math.cos(retreatAngle) * moveRate
        } else if (d > 0.06) {
          vx += (dx / d) * moveRate
          vz += (dz / d) * moveRate
        } else if (Math.hypot(vx, vz) <= 0.12) return

        const scale = Math.max(1, Math.hypot(vx, vz) / moveRate)
        state.vx = vx / scale
        state.vz = vz / scale
      },
      step(dt, obstacles, peers) {
        const { room, worldX: wx, worldZ: wz, vx, vz } = state
        if (!room || dt <= 0) return
        const retreating = retreatTime > 0
        const walking = vx !== 0 || vz !== 0
        let goal = walking ? Math.atan2(vx, vz) : pivot ? retreatAngle : look

        if (walking && shopperInPath(state, vx, vz, peers)) {
          // Prefer retracing the approach, with room to turn aside if another shopper is behind.
          const reverse = Math.atan2(-vx, -vz)
          const offset = retreatOffsets.find((turn) => {
            const angle = reverse + turn
            return !shopperInPath(state, Math.sin(angle) * moveRate, Math.cos(angle) * moveRate, peers)
          })
          goal = reverse + (offset ?? 0)
          retreat(goal, true)
        } else if (walking) {
          pivot = false
          if (retreating) retreatTime -= dt
          scratchPos.x = wx + vx * dt
          scratchPos.z = wz + vz * dt
          const hit = resolveShopperPosition(scratchPos, obstacles)
          const x = scratchPos.x - room.x
          const z = scratchPos.z - room.z
          root.position.x = T.MathUtils.clamp(x, -4.1, 4.1)
          root.position.z = T.MathUtils.clamp(z, -5.1, 5.1)
          if (hit || x !== root.position.x || z !== root.position.z) {
            // Retrace the approach before seeking another stop. A second obstacle
            // ends the retreat early so narrow aisles can't cause endless bouncing.
            if (retreating) retreatTime = 0
            else {
              goal = Math.atan2(-vx, -vz)
              retreat(goal, false)
            }
          }
        } else if (!pivot && (wait -= dt) <= 0) nextStop()

        root.rotation.y += angleTo(root.rotation.y, goal) * Math.min(1, dt * 5)
        const stepDist = Math.hypot(room.x + root.position.x - wx, room.z + root.position.z - wz)
        stride += stepDist * 5.65
        speed = T.MathUtils.damp(speed, stepDist > 0 ? 1 : 0, 9, dt)

        browsePhase += dt
        const swing = Math.sin(stride) * speed
        body.position.y = 0.026 * Math.abs(swing)
        // Varied browsing behavior: scan shelves side-to-side or tilt head to inspect a tape.
        head.rotation.y = (1 - speed) * Math.sin(browsePhase * (inspectMode ? 1.1 : 1.8)) * 0.3
        head.rotation.x = (1 - speed) * (inspectMode ? 0.28 : Math.sin(browsePhase * 0.8) * 0.14 + 0.08)
        for (let i = 0; i < 2; i++) {
          const f = i === 0 ? swing : -swing
          legs[i]!.rotation.x = f * 0.39
          knees[i]!.rotation.x = Math.max(0, -f) * 0.29
          const inspectLift = i === 1 ? (inspectMode ? 0.52 : 0.32) * (1 - speed) : 0
          arms[i]!.rotation.x = -0.31 * f - inspectLift
        }
      },
    }
    return state
  }

  const actors = routes.map(person)
  batchJoints(people, new T.MeshLambertMaterial({ flatShading: true, vertexColors: true }))
  box.dispose()
  round.dispose()
  for (const material of palette.values()) material.dispose()
  return (
    dt: number,
    camera: T.Vector3,
    show: boolean,
    rooms: Room[],
    center: number,
    count: number,
    obstacles: ShopperObstacle[] = [],
  ) => {
    people.visible = show
    if (!show) return
    actors.forEach((actor, i) => {
      // Keep one actor in each adjacent aisle, recycling only the distant one.
      const index = count === 1 ? 0 : center - 1 + ((((i - center + 1) % 3) + 3) % 3)
      actor.plan(camera, index >= 0 && index < count ? rooms[index] : undefined)
    })
    // Every shopper sees the same start-of-frame positions and intended movements.
    for (const actor of actors) actor.step(dt, obstacles, actors)
  }
}
