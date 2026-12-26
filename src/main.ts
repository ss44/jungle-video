import '@fontsource/anton/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/yellowtail/latin-400.css'
import './style.css'
import {
  createIcons,
  Search,
  Bookmark,
  Maximize,
  Minimize,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  UsersRound,
  Map as MapIcon,
  Rotate3d,
  Mouse,
  Move,
} from 'lucide'
import * as T from 'three'
import { loadCovers } from './art'
import { setupAccount } from './account'
import { demo } from './collection'
import { drawMap } from './wayfinding'
import { createStore } from './store'
import { fillDirectory, setupLibrary } from './library'
import { el } from './dom'

const icons = {
  Map: MapIcon,
  Search,
  Bookmark,
  Maximize,
  Minimize,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  UsersRound,
  Rotate3d,
  Mouse,
  Move,
}
createIcons({ icons })
const canvas = el<HTMLCanvasElement>('#world')
const fullscreen = el('#screen')
fullscreen.hidden = !document.fullscreenEnabled
fullscreen.onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement
  fullscreen.title = full ? 'Exit fullscreen' : 'Enter fullscreen'
  fullscreen.setAttribute('aria-label', fullscreen.title)
  fullscreen.innerHTML = full ? '<i data-lucide="minimize"></i>' : '<i data-lucide="maximize"></i>'
  createIcons({ icons })
}
async function start() {
  await Promise.all(
    ['32px Anton', '32px Yellowtail', '600 16px Barlow'].map((font) => document.fonts.load(font)),
  )
  const covers = await loadCovers()
  let collection = demo(covers)
  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const library = setupLibrary(collection, context ? jump : undefined)
  let store: ReturnType<typeof createStore>
  let aisle = 0
  function redraw() {
    dirty = true
  }
  function setupPlex() {
    setupAccount(
      (next) => {
        el<HTMLDialogElement>('#travel').close()
        store?.dispose()
        collection.dispose()
        collection = next
        library.setCollection(next)
        if (context) {
          store = createStore(collection, redraw)
          jump(next.floor.aisle(next.order[0]))
        } else library.browse(false)
      },
      (changed) => {
        library.update(changed)
        if (!context) return
        if (hover) highlight()
        if (travel.open) showMap(Number(destination.value))
        if (aisle >= (collection.floor?.count ?? 0)) jump(0)
        else {
          sync()
          if (dirty) store.move(camera.position, 0, 0)
        }
      },
    )
  }
  if (!context) {
    setupPlex()
    el('#loading p').textContent = 'Enable WebGL 2 for the 3D store, or browse the catalog here.'
    el('#store').classList.add('no-webgl')
    el('#account').addEventListener('close', () => {
      if (!library.active()) library.browse(false)
    })
    el('.brand').onclick = () => library.browse(false)
    if (!library.active()) library.browse(false)
    return
  }
  const renderer = new T.WebGLRenderer({ canvas, context })
  store = createStore(collection, redraw)
  const camera = new T.PerspectiveCamera(55, 1, 0.035, 40)
  camera.rotation.order = 'YXZ'
  let yaw = 0,
    pitch = -0.088,
    dirty = true
  const hint = el('#hint')
  let hover: T.Mesh | undefined
  let scale = 1
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.fov = T.MathUtils.clamp(T.MathUtils.radToDeg(2 * Math.atan(0.97 / camera.aspect)), 55, 80)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      scale * Math.min(2, devicePixelRatio, Math.sqrt(3800000 / innerWidth / innerHeight)),
    )
    renderer.setSize(innerWidth, innerHeight, false)
    dirty = true
  }
  function sync(walking = false) {
    const index = store.sync(camera.position)
    if (walking && aisle === index) return
    aisle = index
    const count = collection.floor?.count ?? 0
    el('#aisles').hidden = count <= 1
    el('#aisles span').textContent = 'Aisle ' + (aisle + 1) + ' / ' + count
    el<HTMLButtonElement>('#aislePrev').disabled = !aisle
    el<HTMLButtonElement>('#aisleNext').disabled = aisle >= count - 1
  }
  function jump(index: number, id?: number) {
    aisle = index
    reset()
    if (id === undefined || !collection.floor) return
    const tape = store.find(id)
    if (!tape) return
    const { shelf } = collection.floor.locate(id)
    const target = tape.getWorldPosition(new T.Vector3())
    yaw = store.room(index).racks[shelf].angle
    const distance = shelf ? 1.38 : 1.55
    camera.position.set(target.x + distance * Math.sin(yaw), 1.55, target.z + distance * Math.cos(yaw))
    pitch = Math.atan2(target.y - camera.position.y, distance)
    highlight(tape, innerWidth / 2, innerHeight / 2)
    canvas.focus()
  }
  el('#aislePrev').onclick = () => jump(aisle - 1)
  el('#aisleNext').onclick = () => jump(aisle + 1)
  function reset() {
    camera.position.set(
      store.room(aisle).x,
      1.55,
      store.room(aisle).z +
        Math.min(
          5.1,
          Math.max(3.35, 1.84 / (camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))),
        ),
    )
    sync()
    yaw = 0
    pitch = -0.088
    dirty = true
    highlight()
  }
  const travel = el<HTMLDialogElement>('#travel')
  const destination = el<HTMLSelectElement>('#destination')
  function showMap(index: number) {
    const floor = collection.floor
    destination.hidden = !floor || floor.count < 2
    if (floor) {
      index = Math.max(0, Math.min(index, floor.count - 1))
      fillDirectory(destination, floor)
      destination.value = String(index)
    }
    const plan = store.plan(index)
    const origin = store.room(index)
    const viewer =
      index === aisle
        ? { x: camera.position.x - origin.x, z: camera.position.z - origin.z, angle: yaw }
        : undefined
    drawMap(el<HTMLCanvasElement>('#travel canvas').getContext('2d')!, plan, viewer)
    const buttons = plan.racks.map((rack, shelf) => {
      const button = document.createElement('button')
      const code = document.createElement('b')
      code.textContent = rack.code
      button.setAttribute('aria-label', plan.demo ? rack.label : rack.label + ' · ' + rack.detail)
      button.append(code, plan.demo ? rack.label : rack.detail)
      button.onclick = () => {
        travel.close()
        jump(index)
        if (shelf) {
          const room = store.room(index)
          yaw = rack.angle
          pitch = -0.16
          const distance = plan.demo ? 2.32 : 1.86
          camera.position.set(
            room.x + rack.x + Math.sin(yaw) * distance,
            1.55,
            room.z + rack.z + Math.cos(yaw) * distance,
          )
          sync()
        }
        canvas.focus()
      }
      return button
    })
    el('#destinations').replaceChildren(...buttons)
    if (!travel.open) travel.showModal()
  }
  destination.onchange = () => showMap(Number(destination.value))
  el('#teleport').onclick = () => showMap(aisle)
  el('#travel .close').onclick = () => travel.close()
  resize()
  window.addEventListener('resize', resize)
  el('.brand').onclick = reset
  const keys = new Set<string>(),
    joy = new T.Vector2()
  let down: { id: number; x: number; y: number; px: number; py: number; moved: boolean } | undefined
  function updateCamera() {
    pitch = T.MathUtils.clamp(pitch, -1.27, 1.15)
    camera.rotation.set(pitch, yaw, 0)
    camera.updateMatrixWorld()
  }
  function pick(x: number, y: number) {
    updateCamera()
    return store.pick(camera, new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2))
  }
  function highlight(tape?: T.Mesh, x = 0, y = 0) {
    if (tape !== hover) {
      hover = tape
      store.highlightTape(tape)
      dirty = true
    }
    hint.hidden = !tape
    canvas.style.cursor = tape ? 'pointer' : down ? 'grabbing' : 'grab'
    if (tape) {
      hint.textContent = collection.items[tape.userData.id].title
      hint.style.left = Math.min(x + 16, innerWidth - hint.offsetWidth - 8) + 'px'
      hint.style.top = Math.min(y + 16, innerHeight - hint.offsetHeight - 8) + 'px'
    }
  }
  canvas.onpointerdown = (e) => {
    if (down || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, moved: false }
    highlight()
  }
  canvas.onpointermove = (e) => {
    const x = e.clientX,
      y = e.clientY
    if (!down) {
      if (e.pointerType === 'mouse') highlight(pick(x, y), x, y)
      return
    }
    if (e.pointerId !== down.id) return
    if (Math.hypot(x - down.x, y - down.y) > 5) down.moved = true
    if (!down.moved) return
    yaw += (x - down.px) * 0.0045
    pitch += (y - down.py) * 0.0037
    dirty = true
    down.px = x
    down.py = y
  }
  let tapped = false
  canvas.onpointerup = (e) => {
    if (!down || e.pointerId !== down.id) return
    tapped = !down.moved
    down = undefined
    highlight()
  }
  // Wait for the browser's click so a touch's compatibility click cannot
  // fall through onto the newly opened case.
  canvas.onclick = (e) => {
    if (!tapped) return
    tapped = false
    const hit = pick(e.clientX, e.clientY)
    if (hit) library.openTape(hit.userData.id)
  }
  canvas.onpointercancel = () => {
    down = undefined
    highlight()
  }
  canvas.onpointerleave = () => highlight()
  const stick = el('#stick')
  function joystick(e: PointerEvent) {
    const r = stick.getBoundingClientRect()
    joy
      .set((e.clientX - r.left - r.width / 2) / 33, (e.clientY - r.top - r.height / 2) / 33)
      .clampLength(0, 1)
    el('#stick div').style.transform = 'translate(' + joy.x * 30 + 'px,' + joy.y * 30 + 'px)'
  }
  function release() {
    joy.set(0, 0)
    el('#stick div').style.transform = ''
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId)
    joystick(e)
  }
  stick.onpointermove = (e) => {
    if (stick.hasPointerCapture(e.pointerId)) joystick(e)
  }
  stick.onlostpointercapture = release
  window.addEventListener('keydown', (e) => {
    if (library.active() || e.ctrlKey || e.altKey || e.metaKey) return
    const k = e.key.toLowerCase()
    if (k === 'm') {
      showMap(aisle)
      return
    }
    if (k === '/') {
      e.preventDefault()
      library.browse(false)
      return
    }
    if (k === 'enter' && !e.repeat && !(document.activeElement instanceof HTMLButtonElement)) {
      // Prevent Enter from also activating the newly focused dialog close button.
      e.preventDefault()
      const hit = pick(innerWidth / 2, innerHeight / 2)
      if (hit) library.openTape(hit.userData.id)
      return
    }
    if (k === 'home') reset()
    keys.add(k)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
  window.addEventListener('blur', () => {
    keys.clear()
    release()
    down = undefined
    highlight()
  })
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  let last = 0,
    lastShopperFrame = 0
  const people = el('#people')
  let showPeople = !matchMedia('(prefers-reduced-motion: reduce)').matches
  function showShoppers(show: boolean) {
    showPeople = show
    people.title = show ? 'Hide shoppers' : 'Show shoppers'
    people.setAttribute('aria-pressed', String(show))
    dirty = true
  }
  showShoppers(showPeople)
  people.onclick = () => showShoppers(!showPeople)
  let samples = 0,
    elapsed = 0
  function frame(t: number) {
    const dt = Math.min(0.06, (t - last) / 1000)
    last = t
    if (library.active() && (hover || keys.size || joy.lengthSq())) {
      keys.clear()
      release()
      highlight()
    }
    const dx = axis('d', 'a') + joy.x,
      dz = axis('s', 'w') + joy.y
    const turn = axis('arrowleft', 'arrowright'),
      tilt = axis('arrowup', 'arrowdown')
    if (dx || dz || turn || tilt) {
      highlight()
      dirty = true
      yaw += turn * 1.9 * dt
      pitch += tilt * 1.4 * dt
      const distance = (dt * 2.15) / Math.max(1, Math.hypot(dx, dz))
      store.move(
        camera.position,
        (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * distance,
        (dz * Math.cos(yaw) - dx * Math.sin(yaw)) * distance,
      )
      if (collection.floor) {
        sync(true)
        // Adjust only during continuous input. Idle frames and background tabs
        // do not indicate how quickly we can draw the store.
        elapsed += dt
        if (++samples === 12) {
          const fps = samples / elapsed
          const next = T.MathUtils.clamp(
            scale + (fps < 20 ? -0.25 : fps < 32 ? -0.1 : fps > 52 ? 0.05 : 0),
            0.55,
            1,
          )
          if (next !== scale) {
            scale = next
            resize()
          }
          samples = elapsed = 0
        }
      }
    }
    if (!document.hidden && !library.active() && showPeople && t - lastShopperFrame >= 1000 / 30) {
      store.animate(Math.min(0.12, (t - lastShopperFrame) / 1000), camera.position, true)
      lastShopperFrame = t
      dirty = true
    }
    if (dirty) {
      store.animate(0, camera.position, showPeople)
      updateCamera()
      renderer.render(store.scene, camera)
      dirty = false
    }
    requestAnimationFrame(frame)
  }
  reset()
  frame(0)
  // Start network timeouts after WebGL has finished compiling the initial scene.
  setupPlex()
  el('#loading').hidden = true
}
start().catch((error) => {
  console.error(error)
  el('#loading p').textContent = 'Couldn’t open the store. Reload to try again.'
})
