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
  Map as MapIcon,
  SlidersHorizontal,
  Sparkles,
  Rotate3d,
  Mouse,
  Move,
} from 'lucide'
import * as T from 'three'
import { WalkingResolution } from './resolution'
import { loadCovers } from './art'
import { setupAccount } from './account'
import { StoreAudio } from './audio'
import { demo, discoveryCollection, type Collection } from './collection'
import { loadDiscoverySnapshot } from './discovery'
import {
  categoryDestinations,
  crossingZ,
  findGenreSpot,
  fixtures,
  laneX,
  primaryCategory,
  randomGenreSpot,
  type CategoryDestination,
} from './floor'
import { parseInviteHash } from './invite'
import { createStore } from './store'
import { setupLibrary } from './library'
import { drawMap } from './wayfinding'
import { el } from './dom'

const icons = {
  Map: MapIcon,
  SlidersHorizontal,
  Sparkles,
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

type UiPrefs = {
  sensitivity: number
  largeLabels: boolean
  highContrast: boolean
  reducedMotion: boolean
}

const prefsKey = 'aisle95:ui-prefs'
function loadUiPrefs(): UiPrefs {
  const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const defaults: UiPrefs = {
    sensitivity: 1,
    largeLabels: false,
    highContrast: false,
    reducedMotion: systemReduced,
  }
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(prefsKey) || 'null')
    if (!raw || typeof raw !== 'object') return defaults
    const r = raw as Record<string, unknown>
    return {
      sensitivity:
        typeof r.sensitivity === 'number' && Number.isFinite(r.sensitivity)
          ? T.MathUtils.clamp(r.sensitivity, 0.4, 2.5)
          : 1,
      largeLabels: Boolean(r.largeLabels),
      highContrast: Boolean(r.highContrast),
      reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : systemReduced,
    }
  } catch {
    return defaults
  }
}

function saveUiPrefs(prefs: UiPrefs) {
  try {
    localStorage.setItem(prefsKey, JSON.stringify(prefs))
  } catch {}
}

function bindBackdropClose(dialog: HTMLDialogElement) {
  let downOnBackdrop = false
  dialog.addEventListener('pointerdown', (e) => {
    downOnBackdrop = e.target === dialog
  })
  dialog.addEventListener('click', (e) => {
    const started = downOnBackdrop
    downOnBackdrop = false
    if (!started || e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close()
  })
}

async function start() {
  const brand = el<HTMLImageElement>('#loading .brand')
  const home = el('header .brand')
  const roomView = el('#store')
  const welcome = el('#welcome')
  const loading = el('#loading')
  const previewSignIn = el<HTMLButtonElement>('#previewSignIn')
  welcome.hidden = true
  loading.hidden = false
  await Promise.all([
    ...['32px Anton', '32px Yellowtail', '600 16px Barlow'].map((font) => document.fonts.load(font)),
    brand.decode().catch(() => {}),
  ])
  const audio = new StoreAudio()
  const prefs = loadUiPrefs()
  const returning = location.hash === '#plex-return'
  const previewSignal = AbortSignal.timeout(returning ? 600 : 3000)
  const snapshot = await loadDiscoverySnapshot(previewSignal)
  const featured =
    snapshot && !returning ? await discoveryCollection(snapshot, previewSignal) : undefined
  let collection: Collection = featured ?? demo(await loadCovers())
  let invite = parseInviteHash(location.hash)
  if (invite) history.replaceState(null, '', location.pathname + location.search)
  el('#posterCredit').hidden = !featured

  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const library = setupLibrary(collection, context ? jump : undefined, (kind) => audio.playEffect(kind))
  let store: ReturnType<typeof createStore> | undefined
  let aisle = 0
  let schedule = () => {}
  let dirty = true

  function redraw() {
    dirty = true
    schedule()
  }

  // Settings & accessibility UI wiring.
  const settingsDialog = el<HTMLDialogElement>('#settings')
  const settingShoppers = el<HTMLInputElement>('#settingShoppers')
  const settingReducedMotion = el<HTMLInputElement>('#settingReducedMotion')
  const settingAmbient = el<HTMLInputElement>('#settingAmbient')
  const settingEffects = el<HTMLInputElement>('#settingEffects')
  const settingVolume = el<HTMLInputElement>('#settingVolume')
  const volumeValue = el('#volumeValue')
  const settingSensitivity = el<HTMLInputElement>('#settingSensitivity')
  const sensitivityValue = el('#sensitivityValue')
  const settingLargeLabels = el<HTMLInputElement>('#settingLargeLabels')
  const settingHighContrast = el<HTMLInputElement>('#settingHighContrast')
  const people = el('#people')
  const clerkDialog = el<HTMLDialogElement>('#clerkDialog')
  const clerkQuote = el('#clerkQuote')
  const clerkInspect = el<HTMLButtonElement>('#clerkInspect')
  const clerkAnother = el<HTMLButtonElement>('#clerkAnother')
  let showPeople = !prefs.reducedMotion
  let clerkPickId: number | undefined
  let initialGenre: string | undefined
  let selectedCategory: string | undefined

  bindBackdropClose(settingsDialog)
  bindBackdropClose(clerkDialog)
  el('#settings .close').onclick = () => settingsDialog.close()
  el('#clerkDialog .close').onclick = () => clerkDialog.close()
  el('#openSettings').onclick = () => {
    if (!settingsDialog.open) settingsDialog.showModal()
  }

  function applyVisualPrefs() {
    document.body.classList.toggle('large-labels', prefs.largeLabels)
    document.body.classList.toggle('high-contrast', prefs.highContrast)
    document.body.classList.toggle('reduced-motion', prefs.reducedMotion)
    settingReducedMotion.checked = prefs.reducedMotion
    settingLargeLabels.checked = prefs.largeLabels
    settingHighContrast.checked = prefs.highContrast
    settingSensitivity.value = String(prefs.sensitivity)
    sensitivityValue.textContent = prefs.sensitivity.toFixed(1) + '×'
  }

  function showShoppers(show: boolean) {
    showPeople = show
    people.title = show ? 'Hide shoppers' : 'Show shoppers'
    people.setAttribute('aria-pressed', String(show))
    settingShoppers.checked = show
    redraw()
  }

  function openClerkPick(excludeId?: number) {
    if (!collection.connection) return
    const pool = collection.order.filter((id) => {
      const item = collection.items[id]
      if (!item) return false
      if (id === excludeId && collection.order.length > 1) return false
      return true
    })
    if (!pool.length) return
    const unwatched = pool.filter((id) => {
      const item = collection.items[id]
      return item && (!('watched' in item) || !item.watched)
    })
    const candidates = unwatched.length ? unwatched : pool
    const chosen = candidates[Math.floor(Math.random() * candidates.length)]!
    const item = collection.items[chosen]!
    clerkPickId = chosen
    const lines = [
      `“Looking for something good tonight? Try ${item.title}${item.year ? ` (${item.year})` : ''} — ${item.genre}. Be kind, rewind!”`,
      `“Just put ${item.title} back on the shelf! Great ${item.genre.toLowerCase()} pick if you haven’t caught it yet.”`,
      `“Staff favorite behind the counter: ${item.title}. Flip the box to read the back!”`,
    ]
    clerkQuote.textContent = lines[chosen % lines.length]!
    audio.playEffect('clerk')
    if (!clerkDialog.open) clerkDialog.showModal()
  }

  clerkInspect.onclick = () => {
    clerkDialog.close()
    if (clerkPickId !== undefined) library.openTape(clerkPickId)
  }
  clerkAnother.onclick = () => openClerkPick(clerkPickId)
  el('#askClerk').onclick = () => openClerkPick()

  settingShoppers.onchange = () => showShoppers(settingShoppers.checked)
  settingReducedMotion.onchange = () => {
    prefs.reducedMotion = settingReducedMotion.checked
    saveUiPrefs(prefs)
    applyVisualPrefs()
    if (prefs.reducedMotion && showPeople) showShoppers(false)
  }
  settingLargeLabels.onchange = () => {
    prefs.largeLabels = settingLargeLabels.checked
    saveUiPrefs(prefs)
    applyVisualPrefs()
  }
  settingHighContrast.onchange = () => {
    prefs.highContrast = settingHighContrast.checked
    saveUiPrefs(prefs)
    applyVisualPrefs()
  }
  settingSensitivity.oninput = () => {
    prefs.sensitivity = T.MathUtils.clamp(Number(settingSensitivity.value) || 1, 0.4, 2.5)
    saveUiPrefs(prefs)
    applyVisualPrefs()
  }
  settingAmbient.onchange = () => audio.configure({ ambient: settingAmbient.checked })
  settingEffects.onchange = () => audio.configure({ effects: settingEffects.checked })
  settingVolume.oninput = () => {
    const pct = T.MathUtils.clamp(Number(settingVolume.value) || 0, 0, 100)
    volumeValue.textContent = pct + '%'
    audio.configure({ volume: pct / 100 })
  }

  applyVisualPrefs()
  showShoppers(showPeople)
  people.onclick = () => showShoppers(!showPeople)

  function setupPlex() {
    setupAccount(
      (next) => {
        const enteringFromPreview = !collection.connection
        el<HTMLDialogElement>('#travel').close()
        clerkDialog.close()
        store?.dispose()
        collection.dispose()
        collection = next
        library.setCollection(next)
        if (context) {
          resolution = new WalkingResolution()
          resize()
          store = createStore(collection, brand, redraw)
          const spot = next.floor ? randomGenreSpot(next.floor) : undefined
          initialGenre = spot?.genre
          if (spot) faceShelf(spot.aisle, spot.shelf)
          else jump(next.floor.firstOccupied())
        } else if (!invite) library.browse(false)
        if (invite) {
          library.setInvite(invite)
          invite = undefined
        }
        welcome.hidden = true
        roomView.classList.remove('demo-preview')
        canvas.inert = !context
        home.inert = false
        if (enteringFromPreview && context && !library.active()) canvas.focus()
      },
      (changed) => {
        library.update(changed)
        if (!context || !store) return
        store.updatePosters(changed)
        if (hover) highlight()
        if (travel.open) showMap()
        const floor = collection.floor
        if (floor && initialGenre && !library.active()) {
          const currentItems = floor.contents(aisle)
          if (!currentItems.some((item) => primaryCategory(item) === initialGenre)) {
            const moved = findGenreSpot(floor, initialGenre)
            if (moved) {
              faceShelf(moved.aisle, moved.shelf)
              return
            }
          }
        }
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
  function openStore() {
    welcome.hidden = !!collection.connection
    previewSignIn.hidden = false
    loading.hidden = true
    setupPlex()
  }
  if (!context) {
    roomView.classList.add('no-webgl')
    el('#previewFallback').hidden = false
    el('#account').addEventListener('close', () => {
      if (collection.connection && !library.active()) library.browse(false)
    })
    home.onclick = () => library.browse(false)
    openStore()
    return
  }

  const renderer = new T.WebGLRenderer({ canvas, context })
  store = createStore(collection, brand, redraw)
  const camera = new T.PerspectiveCamera(55, 1, 0.035, 40)
  camera.rotation.order = 'YXZ'
  let yaw = 0,
    pitch = -0.088,
    contextLost = false
  const hint = el('#hint')
  let hover: T.Mesh | undefined
  let hoverClerk = false
  let hintWidth = 0,
    hintHeight = 0
  let resolution = new WalkingResolution()

  function resize() {
    if (!innerWidth || !innerHeight) return
    camera.aspect = innerWidth / innerHeight
    camera.fov = T.MathUtils.clamp(T.MathUtils.radToDeg(2 * Math.atan(0.97 / camera.aspect)), 55, 80)
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(
      innerWidth,
      innerHeight,
      resolution.scale * Math.min(2, devicePixelRatio, Math.sqrt(3800000 / innerWidth / innerHeight)),
    )
    redraw()
  }
  function sync(walking = false) {
    if (!store) return
    const index = store.sync(camera.position)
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
    initialGenre = undefined
    const count = Math.max(1, collection.floor?.count ?? 1)
    aisle = T.MathUtils.clamp(index, 0, count - 1)
    reset()
    if (id === undefined || !collection.floor || !store) return
    const tape = store.find(id)
    if (!tape) return
    const { shelf } = collection.floor.locate(id)
    const rackPose = store.room(aisle).racks[shelf]
    if (!rackPose) return
    const target = tape.getWorldPosition(new T.Vector3())
    yaw = rackPose.angle
    const distance = shelf ? 1.38 : 1.55
    camera.position.set(target.x + distance * Math.sin(yaw), 1.55, target.z + distance * Math.cos(yaw))
    store.move(camera.position, 0, 0)
    pitch = Math.atan2(target.y - camera.position.y, distance)
    highlight(tape, innerWidth / 2, innerHeight / 2)
    canvas.focus()
  }
  function faceShelf(index: number, shelf: number) {
    const count = Math.max(1, collection.floor?.count ?? 1)
    aisle = T.MathUtils.clamp(index, 0, count - 1)
    reset()
    if (!shelf || !store) return
    const room = store.room(aisle)
    const rack = room.racks[shelf]
    if (!rack) return
    yaw = rack.angle
    pitch = -0.14
    const distance = Math.min(
      3.1,
      Math.max(1.95, 1.45 / (camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))),
    )
    camera.position.set(
      room.x + rack.x + Math.sin(yaw) * distance,
      1.55,
      room.z + rack.z + Math.cos(yaw) * distance,
    )
    store.move(camera.position, 0, 0)
    sync()
    redraw()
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
    if (!store) return
    selectedCategory = initialGenre
    const origin = store.room(aisle)
    camera.position.set(
      origin.x,
      1.55,
      origin.z +
        Math.min(
          5.1,
          Math.max(crossingZ, 1.84 / (camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))),
        ),
    )
    sync()
    yaw = 0
    pitch = -0.088
    highlight()
    redraw()
  }

  // Teleport map dialog (M)
  const travel = el<HTMLDialogElement>('#travel')
  const travelCanvas = el<HTMLCanvasElement>('#travel canvas')
  const destinationList = el('#destinations')
  bindBackdropClose(travel)
  function teleportToShelf(targetAisle: number, targetShelf: number, category: string) {
    travel.close()
    audio.playEffect('teleport')
    jump(targetAisle)
    selectedCategory = category
    if (targetShelf && store) {
      const room = store.room(targetAisle)
      const rack = room.racks[targetShelf]
      if (rack) {
        yaw = rack.angle
        pitch = -0.16
        const distance = 1.86
        camera.position.set(
          room.x + rack.x + Math.sin(yaw) * distance,
          1.55,
          room.z + rack.z + Math.cos(yaw) * distance,
        )
        store.move(camera.position, 0, 0)
        sync()
        redraw()
      }
    }
    canvas.focus()
  }
  function currentCategory() {
    const floor = collection.floor
    if (!floor || !store) return undefined
    const items = floor.contents(aisle)
    if (!items.length) return undefined
    // Facing a shelf can put the camera closer to the shelf behind it.
    // Keep the chosen category until the viewer moves or resets.
    if (selectedCategory && items.some((item) => primaryCategory(item) === selectedCategory))
      return selectedCategory
    const origin = store.room(aisle)
    const lx = camera.position.x - origin.x
    const lz = camera.position.z - origin.z
    let bestShelf = 0
    let bestDist = Infinity
    origin.racks.forEach((rack, idx) => {
      const d = Math.hypot(lx - rack.x, lz - rack.z)
      if (d < bestDist) {
        bestDist = d
        bestShelf = idx
      }
    })
    const shelfItems = items.filter((item) => floor.locate(item.id).shelf === bestShelf)
    const shelfItem = shelfItems[0] ?? items[0]!
    return primaryCategory(shelfItem)
  }
  function showMap() {
    const floor = collection.floor
    const mapCtx = travelCanvas.getContext('2d')
    if (!store || !floor || !mapCtx) return
    const categories = categoryDestinations(floor)
    if (!categories.length) {
      destinationList.replaceChildren()
      return
    }
    destinationList.classList.add('categories')
    const current = currentCategory()
    const active = categories.find((cat) => cat.name === current) ?? categories[0]!

    const renderPreview = (cat: CategoryDestination) => {
      if (!store) return
      const plan = store.plan(cat.aisle)
      const origin = store.room(cat.aisle)
      const viewer =
        cat.aisle === aisle
          ? { x: camera.position.x - origin.x, z: camera.position.z - origin.z, angle: yaw }
          : undefined
      const activeCode = String(cat.shelf + 1)
      drawMap(mapCtx, plan, viewer, cat.name, activeCode)
    }

    renderPreview(active)

    const buttons = categories.map((cat) => {
      const button = document.createElement('button')
      const name = document.createElement('span')
      name.className = 'dest-name'
      name.setAttribute('dir', 'auto')
      name.textContent = cat.name
      const count = document.createElement('small')
      count.className = 'dest-count'
      count.textContent = String(cat.count)
      if (cat.name === current) button.setAttribute('aria-current', 'location')
      button.setAttribute(
        'aria-label',
        `${cat.name} (${cat.count} ${cat.count === 1 ? 'title' : 'titles'})`,
      )
      button.append(name, count)
      button.onmouseenter = button.onfocus = () => renderPreview(cat)
      button.onclick = () => teleportToShelf(cat.aisle, cat.shelf, cat.name)
      return button
    })
    destinationList.replaceChildren(...buttons)
    if (!travel.open) travel.showModal()
  }
  el('#teleport').onclick = () => showMap()
  el('#travel .close').onclick = () => travel.close()
  travel.onclose = () => {
    destinationList.replaceChildren()
  }

  resize()
  window.addEventListener('resize', resize)
  home.onclick = () => {
    initialGenre = undefined
    reset()
  }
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
  function pickClerk(x: number, y: number) {
    if (!collection.connection) return false
    updateCamera()
    return (
      store?.pickClerk(camera, new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)) ??
      false
    )
  }
  function highlight(tape?: T.Mesh, x = 0, y = 0, clerk = false) {
    const changed = tape !== hover || clerk !== hoverClerk
    if (changed) {
      hover = tape
      hoverClerk = clerk
      store?.highlightTape(tape)
      redraw()
    }
    hint.hidden = !tape && !clerk
    if (!tape && !clerk && changed) hint.textContent = ''
    canvas.style.cursor = tape || clerk ? 'pointer' : down ? 'grabbing' : 'grab'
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
    } else if (clerk) {
      if (changed) {
        hint.textContent = 'Ask the clerk for a pick'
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
      if (e.pointerType === 'mouse') {
        const hit = pick(x, y)
        if (hit) highlight(hit, x, y, false)
        else highlight(undefined, x, y, pickClerk(x, y))
      }
      return
    }
    if (e.pointerId !== down.id) return
    if (Math.hypot(x - down.x, y - down.y) > 5) {
      down.moved = true
      initialGenre = undefined
    }
    if (!down.moved) return
    yaw += (x - down.px) * 0.0045 * prefs.sensitivity
    pitch += (y - down.py) * 0.0037 * prefs.sensitivity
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
  canvas.onclick = (e) => {
    if (!tapped) return
    tapped = false
    const hit = pick(e.clientX, e.clientY)
    if (hit) {
      initialGenre = undefined
      library.openTape(hit.userData.id)
      return
    }
    if (pickClerk(e.clientX, e.clientY)) openClerkPick()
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
    if (!collection.connection || library.active() || e.ctrlKey || e.altKey || e.metaKey) return
    const k = movementKey(e)
    if (e.key === '/') {
      e.preventDefault()
      library.browse(false)
      return
    }
    if (k === 'm') {
      e.preventDefault()
      initialGenre = undefined
      showMap()
      return
    }
    const activeEl = document.activeElement
    const interactive =
      activeEl instanceof HTMLElement &&
      !!activeEl.closest('a, button, input, select, textarea, [role="button"]')
    if (k === 'enter' && !e.repeat && !interactive) {
      e.preventDefault()
      const hit = pick(innerWidth / 2, innerHeight / 2)
      if (hit) {
        initialGenre = undefined
        library.openTape(hit.userData.id)
      }
      return
    }
    if (k === 'home') {
      e.preventDefault()
      initialGenre = undefined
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

  // Optional gamepad support (only polls when at least one controller is connected).
  let gamepadsConnected = 0
  const prevButtons = new Map<number, boolean>()
  function updateGamepadCount() {
    const pads = navigator.getGamepads?.() ?? []
    gamepadsConnected = [...pads].filter(Boolean).length
    if (gamepadsConnected > 0) schedule()
  }
  window.addEventListener('gamepadconnected', updateGamepadCount)
  window.addEventListener('gamepaddisconnected', updateGamepadCount)

  function pollGamepad() {
    if (!gamepadsConnected) return { dx: 0, dz: 0, turn: 0, tilt: 0 }
    const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean)
    if (!pad) {
      gamepadsConnected = 0
      return { dx: 0, dz: 0, turn: 0, tilt: 0 }
    }
    const deadzone = (v: number) => (Math.abs(v) > 0.18 ? v : 0)
    const dx = deadzone(pad.axes[0] ?? 0)
    const dz = deadzone(pad.axes[1] ?? 0)
    const turn = -deadzone(pad.axes[2] ?? 0)
    const tilt = -deadzone(pad.axes[3] ?? 0)

    const pressed = (idx: number) => {
      const now = Boolean(pad.buttons[idx]?.pressed)
      const was = prevButtons.get(idx) ?? false
      prevButtons.set(idx, now)
      return now && !was
    }
    if (pressed(0)) {
      if (el<HTMLDialogElement>('#inspect').open) el('#flip').click()
      else if (!library.active()) {
        const hit = pick(innerWidth / 2, innerHeight / 2)
        if (hit) {
          initialGenre = undefined
          library.openTape(hit.userData.id)
        }
      }
    }
    if (pressed(1)) {
      const openDialog = document.querySelector<HTMLDialogElement>('dialog[open]')
      openDialog?.close()
    }
    if (pressed(2) && collection.connection && !library.active()) library.browse(false)
    if (pressed(3) && collection.connection && !library.active()) showMap()
    if (pressed(4) && !library.active()) el('#aislePrev').click()
    if (pressed(5) && !library.active()) el('#aisleNext').click()

    return { dx, dz, turn, tilt }
  }

  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  let last = 0,
    lastShopperFrame = 0,
    rafId = 0
  // Bootstrap draws synchronously. Redraw requests during a frame are
  // consumed by its one successor, including aisle and resolution changes.
  let rendering = true
  let tourAngle = 0

  function walkPreview(dt: number) {
    // Circle the New Releases island using the clear side and crossing lanes.
    const { x, z } = fixtures[0]
    tourAngle = (tourAngle + dt * 0.22) % (2 * Math.PI)
    const nextX = x + laneX * Math.sin(tourAngle)
    const nextZ = z + (crossingZ - z) * Math.cos(tourAngle)
    store?.move(camera.position, nextX - camera.position.x, nextZ - camera.position.z)
    yaw = Math.atan2(camera.position.x - x, camera.position.z - z)
    dirty = true
  }

  function needsLoop() {
    if (contextLost || document.hidden || library.active()) return false
    if (dirty) return true
    if (!collection.connection) return !prefs.reducedMotion || showPeople
    return showPeople || keys.size > 0 || joy.lengthSq() > 0 || gamepadsConnected > 0
  }
  schedule = () => {
    if (rendering || rafId || !needsLoop()) return
    last = performance.now()
    rafId = requestAnimationFrame(frame)
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', schedule)
  }
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden)
    schedule()
  })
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
    store = createStore(collection, brand, redraw)
    sync()
    redraw()
  })

  function walkPlayer(dt: number, interval: number) {
    const gp = pollGamepad()
    if (library.active()) {
      if (hover || hoverClerk || keys.size || joy.lengthSq()) {
        keys.clear()
        release()
        highlight()
      }
      return
    }
    const dx = axis('d', 'a') + joy.x + gp.dx,
      dz = axis('s', 'w') + joy.y + gp.dz
    const turn = axis('arrowleft', 'arrowright') + gp.turn,
      tilt = axis('arrowup', 'arrowdown') + gp.tilt
    if (dx || dz || turn || tilt) {
      initialGenre = undefined
      selectedCategory = undefined
      highlight()
      dirty = true
      yaw += turn * 1.9 * prefs.sensitivity * dt
      pitch += tilt * 1.4 * prefs.sensitivity * dt
      const distance = (dt * 2.15) / Math.max(1, Math.hypot(dx, dz))
      store?.move(
        camera.position,
        (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * distance,
        (dz * Math.cos(yaw) - dx * Math.sin(yaw)) * distance,
      )
      if (collection.floor) {
        sync(true)
        if (resolution.sample(interval)) resize()
      }
    }
  }

  function frame(t: number) {
    rafId = 0
    if (contextLost || document.hidden) {
      rendering = false
      return
    }
    rendering = true
    const interval = Math.max(0, (t - last) / 1000)
    const dt = Math.min(0.06, interval)
    last = t
    if (collection.connection) walkPlayer(dt, interval)
    else if (!prefs.reducedMotion && !library.active()) walkPreview(dt)
    const shoppersDue = showPeople && t - lastShopperFrame >= 1000 / 30 - 0.5
    if (!library.active() && (dirty || shoppersDue) && store) {
      const step = shoppersDue ? Math.min(0.12, (t - lastShopperFrame) / 1000) : 0
      if (shoppersDue) lastShopperFrame = t
      store.animate(step, camera.position, showPeople)
      updateCamera()
      dirty = store.prepare(camera.position)
      renderer.render(store.scene, camera)
    }
    rendering = false
    if (needsLoop()) rafId = requestAnimationFrame(frame)
  }

  reset()
  if (!prefs.reducedMotion) walkPreview(0)
  frame(performance.now())
  // Start network timeouts after WebGL has finished compiling the initial scene.
  openStore()
}

start().catch((error) => {
  console.error(error)
  el('#loading p').textContent = 'Couldn’t open the store. Reload to try again.'
  el('#loading progress').hidden = true
})
