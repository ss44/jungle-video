import '@fontsource/anton/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/yellowtail/latin-400.css'
import './style.css'
import {
  createElement,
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
  Rotate3d,
  Mouse,
  Move,
} from 'lucide'
import * as T from 'three'
import { loadCovers } from './art'
import { setupAccount } from './account'
import { demo, discoveryCollection, type Collection } from './collection'
import { loadDiscoverySnapshot } from './discovery'
import { fixtures, spacing } from './floor'
import { createStore } from './store'
import { setupLibrary } from './library'
import { el } from './dom'

const icons = {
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
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    // Fullscreen can be blocked by browser policy or permissions.
  }
}
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement
  fullscreen.title = full ? 'Exit fullscreen' : 'Enter fullscreen'
  fullscreen.setAttribute('aria-label', fullscreen.title)
  fullscreen.replaceChildren(createElement(full ? Minimize : Maximize))
}
const movementKey = (e: KeyboardEvent) => {
  if (e.code === 'KeyW') return 'w'
  if (e.code === 'KeyA') return 'a'
  if (e.code === 'KeyS') return 's'
  if (e.code === 'KeyD') return 'd'
  return e.key.toLowerCase()
}
async function start() {
  await Promise.all(
    ['32px Anton', '32px Yellowtail', '600 16px Barlow'].map((font) => document.fonts.load(font)),
  )
  const covers = await loadCovers()
  let collection: Collection = demo(covers)
  let signedIn = false
  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const library = setupLibrary(collection, context ? jump : undefined)
  let store: ReturnType<typeof createStore> | undefined
  let aisle = 0
  let schedule = () => {}
  function redraw() {
    dirty = true
    schedule()
  }
  function swapPreLogin(next: Collection) {
    if (signedIn) {
      next.dispose()
      return
    }
    store?.dispose()
    collection.dispose()
    collection = next
    library.setCollection(next)
    if (context) {
      scale = 1
      resize()
      store = createStore(collection, redraw)
      reset()
    }
  }
  function loadPreLoginDiscovery() {
    if (location.hash === '#plex-return') return
    void loadDiscoverySnapshot().then((snapshot) => {
      if (!snapshot || signedIn) return
      if (!snapshot.trending.length && !snapshot.comingSoon.length) return
      swapPreLogin(discoveryCollection(snapshot))
    })
  }
  function setupPlex() {
    setupAccount(
      (next) => {
        signedIn = true
        store?.dispose()
        collection.dispose()
        collection = next
        library.setCollection(next)
        if (context) {
          scale = 1
          resize()
          store = createStore(collection, redraw)
          const first = next.order[0]
          jump(first !== undefined ? next.floor.aisle(first) : next.floor.firstOccupied())
        } else library.browse(false)
      },
      (changed) => {
        library.update(changed)
        if (!context || !store) return
        if (hover && changed.has(hover.userData.id)) highlight()
        const floor = collection.floor
        if (floor && (aisle >= floor.count || !floor.contents(aisle).length)) jump(floor.firstOccupied())
        else {
          sync()
          if (dirty) store.move(camera.position, 0, 0)
        }
      },
      (sign) => {
        store?.setSign(sign)
      },
    )
  }
  if (!context) {
    setupPlex()
    loadPreLoginDiscovery()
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
    dirty = true,
    contextLost = false
  const hint = el('#hint')
  let hover: T.Mesh | undefined
  let hintWidth = 0,
    hintHeight = 0
  let scale = 1
  function resize() {
    if (!innerWidth || !innerHeight) return
    camera.aspect = innerWidth / innerHeight
    camera.fov = T.MathUtils.clamp(T.MathUtils.radToDeg(2 * Math.atan(0.97 / camera.aspect)), 55, 80)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      scale * Math.min(2, devicePixelRatio, Math.sqrt(3800000 / innerWidth / innerHeight)),
    )
    renderer.setSize(innerWidth, innerHeight, false)
    redraw()
  }
  function sync(walking = false) {
    if (!store) return
    const index = store.sync(camera.position.x)
    if (walking && aisle === index) return
    aisle = index
    const floor = collection.floor
    const count = floor?.count ?? 0
    el('#aisles').hidden = count <= 1
    el('#aisles span').textContent = 'Aisle ' + (aisle + 1) + ' / ' + count
    el<HTMLButtonElement>('#aislePrev').disabled = !floor || floor.stepOccupied(aisle, -1) === undefined
    el<HTMLButtonElement>('#aisleNext').disabled = !floor || floor.stepOccupied(aisle, 1) === undefined
  }
  function jump(index: number, id?: number) {
    const count = Math.max(1, collection.floor?.count ?? 1)
    aisle = T.MathUtils.clamp(index, 0, count - 1)
    reset()
    if (id === undefined || !collection.floor) return
    const tape = store?.find(id)
    if (!tape) return
    const { shelf } = collection.floor.locate(id)
    const fixture = fixtures[shelf]
    if (!fixture) return
    const target = tape.getWorldPosition(new T.Vector3())
    yaw = fixture.angle
    const distance = 1.55
    camera.position.set(target.x + distance * Math.sin(yaw), 1.55, target.z + distance * Math.cos(yaw))
    store?.move(camera.position, 0, 0)
    pitch = Math.atan2(target.y - camera.position.y, distance)
    highlight(tape, innerWidth / 2, innerHeight / 2)
    canvas.focus()
  }
  el('#aislePrev').onclick = () => {
    const prev = collection.floor?.stepOccupied(aisle, -1)
    if (prev !== undefined) jump(prev)
  }
  el('#aisleNext').onclick = () => {
    const next = collection.floor?.stepOccupied(aisle, 1)
    if (next !== undefined) jump(next)
  }
  function reset() {
    camera.position.set(
      aisle * spacing,
      1.55,
      Math.min(
        5.1,
        Math.max(3.35, 1.84 / (camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))),
      ),
    )
    sync()
    yaw = 0
    pitch = -0.088
    highlight()
    redraw()
  }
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
    return store?.pick(camera, new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2))
  }
  function highlight(tape?: T.Mesh, x = 0, y = 0) {
    const changed = tape !== hover
    if (changed) {
      hover = tape
      store?.highlightTape(tape)
      redraw()
    }
    hint.hidden = !tape
    canvas.style.cursor = tape ? 'pointer' : down ? 'grabbing' : 'grab'
    if (tape) {
      const item = collection.items[tape.userData.id]
      if (!item) {
        hint.hidden = true
        return
      }
      if (changed) {
        hint.textContent = item.title
        hintWidth = hint.offsetWidth
        hintHeight = hint.offsetHeight
      }
      hint.style.left = Math.min(x + 16, innerWidth - hintWidth - 8) + 'px'
      hint.style.top = Math.min(y + 16, innerHeight - hintHeight - 8) + 'px'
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
    redraw()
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
    tapped = false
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
    schedule()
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
    const k = movementKey(e)
    if (e.key === '/') {
      e.preventDefault()
      library.browse(false)
      return
    }
    const activeEl = document.activeElement
    const interactive =
      activeEl instanceof HTMLElement &&
      !!activeEl.closest('a, button, input, select, textarea, [role="button"]')
    if (k === 'enter' && !e.repeat && !interactive) {
      // Prevent Enter from also activating the newly focused dialog close button.
      e.preventDefault()
      const hit = pick(innerWidth / 2, innerHeight / 2)
      if (hit) library.openTape(hit.userData.id)
      return
    }
    if (k === 'home') {
      e.preventDefault()
      reset()
    }
    keys.add(k)
    schedule()
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(movementKey(e))
    keys.delete(e.key.toLowerCase())
  })
  window.addEventListener('blur', () => {
    keys.clear()
    release()
    down = undefined
    tapped = false
    highlight()
  })
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  let last = 0,
    lastShopperFrame = 0,
    rafId = 0
  const people = el('#people')
  let showPeople = !matchMedia('(prefers-reduced-motion: reduce)').matches
  function showShoppers(show: boolean) {
    showPeople = show
    people.title = show ? 'Hide shoppers' : 'Show shoppers'
    people.setAttribute('aria-pressed', String(show))
    redraw()
  }
  showShoppers(showPeople)
  people.onclick = () => showShoppers(!showPeople)
  let samples = 0,
    elapsed = 0
  function needsLoop() {
    if (contextLost || document.hidden) return false
    if (dirty) return true
    if (library.active()) return false
    return showPeople || keys.size > 0 || joy.lengthSq() > 0
  }
  schedule = () => {
    if (rafId || !needsLoop()) return
    last = performance.now()
    rafId = requestAnimationFrame(frame)
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', schedule)
  }
  document.addEventListener('visibilitychange', schedule)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    contextLost = true
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (!library.active()) library.browse(false)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    store?.dispose()
    store = createStore(collection, redraw)
    sync()
    redraw()
  })
  function frame(t: number) {
    rafId = 0
    if (contextLost) return
    const dt = Math.max(0, Math.min(0.06, (t - last) / 1000))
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
      store?.move(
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
          const fps = elapsed > 0 ? samples / elapsed : 60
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
      store?.animate(Math.max(0, Math.min(0.12, (t - lastShopperFrame) / 1000)), camera.position, true)
      lastShopperFrame = t
      dirty = true
    }
    if (dirty && store) {
      store.animate(0, camera.position, showPeople)
      updateCamera()
      renderer.render(store.scene, camera)
      dirty = false
    }
    if (needsLoop()) rafId = requestAnimationFrame(frame)
  }
  reset()
  frame(performance.now())
  // Start network timeouts after WebGL has finished compiling the initial scene.
  setupPlex()
  loadPreLoginDiscovery()
  el('#loading').hidden = true
}
start().catch((error) => {
  console.error(error)
  el('#loading p').textContent = 'Couldn’t open the store. Reload to try again.'
})
