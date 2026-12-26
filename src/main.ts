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
  LayoutGrid,
  SlidersHorizontal,
  Sparkles,
  Rotate3d,
  Mouse,
  Move,
} from 'lucide'
import * as T from 'three'
import { loadCovers } from './art'
import { setupAccount } from './account'
import { StoreAudio } from './audio'
import { demo, discoveryCollection, type Collection } from './collection'
import {
  buildPrivacySafeReport,
  clearDiagnostics,
  getDiagnostics,
  onDiagnosticsChange,
  recordFrameSample,
  recordStartup,
  setPerformanceDiagnostics,
} from './diagnostics'
import { categoryDestinations, primaryCategory, shelfNames, type CategoryDestination } from './floor'
import { loadDiscoverySnapshot } from './discovery'
import { parseInviteHash } from './invite'
import { createStore } from './store'
import { setupLibrary } from './library'
import { drawMap } from './wayfinding'
import { el } from './dom'

const icons = {
  Map: MapIcon,
  LayoutGrid,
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
  catalogMode: boolean
}

const prefsKey = 'aisle95:ui-prefs'
function loadUiPrefs(): UiPrefs {
  const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const defaults: UiPrefs = {
    sensitivity: 1,
    largeLabels: false,
    highContrast: false,
    reducedMotion: systemReduced,
    catalogMode: false,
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
      catalogMode: Boolean(r.catalogMode),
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
  const bootStart = performance.now()
  await Promise.all(
    ['32px Anton', '32px Yellowtail', '600 16px Barlow'].map((font) => document.fonts.load(font)),
  )
  const audio = new StoreAudio()
  const prefs = loadUiPrefs()
  const covers = await loadCovers()
  let collection: Collection = demo(covers)
  let signedIn = false
  const initialInvite = parseInviteHash(location.hash)
  if (initialInvite) history.replaceState(null, '', location.pathname + location.search)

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

  // Settings & accessibility UI wiring (works in both 3D and catalog-only modes).
  const settingsDialog = el<HTMLDialogElement>('#settings')
  const viewModeBtn = el<HTMLButtonElement>('#viewMode')
  const settingCatalogMode = el<HTMLInputElement>('#settingCatalogMode')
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
  const settingPerf = el<HTMLInputElement>('#settingPerf')
  const diagSummary = el('#diagSummary')
  const diagReport = el('#diagReport')
  const copyDiag = el<HTMLButtonElement>('#copyDiag')
  const clearDiag = el<HTMLButtonElement>('#clearDiag')
  const people = el('#people')
  const clerkDialog = el<HTMLDialogElement>('#clerkDialog')
  const clerkQuote = el('#clerkQuote')
  const clerkInspect = el<HTMLButtonElement>('#clerkInspect')
  const clerkAnother = el<HTMLButtonElement>('#clerkAnother')
  let showPeople = !prefs.reducedMotion
  let clerkPickId: number | undefined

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
    el('#store').classList.toggle('catalog-mode', prefs.catalogMode)
    settingCatalogMode.checked = prefs.catalogMode
    settingCatalogMode.disabled = !context
    settingReducedMotion.checked = prefs.reducedMotion
    settingLargeLabels.checked = prefs.largeLabels
    settingHighContrast.checked = prefs.highContrast
    settingSensitivity.value = String(prefs.sensitivity)
    sensitivityValue.textContent = prefs.sensitivity.toFixed(1) + '×'
    viewModeBtn.hidden = !context
    viewModeBtn.setAttribute('aria-pressed', String(prefs.catalogMode))
    viewModeBtn.title = prefs.catalogMode ? 'Return to 3D store' : 'Switch to non-3D catalog view'
    viewModeBtn.setAttribute('aria-label', viewModeBtn.title)
  }

  function showShoppers(show: boolean) {
    showPeople = show
    people.title = show ? 'Hide shoppers' : 'Show shoppers'
    people.setAttribute('aria-pressed', String(show))
    settingShoppers.checked = show
    redraw()
  }

  function setCatalogMode(enabled: boolean) {
    if (!context) return
    prefs.catalogMode = enabled
    saveUiPrefs(prefs)
    applyVisualPrefs()
    if (enabled) {
      if (!library.active()) library.browse(false)
    } else {
      const lib = el<HTMLDialogElement>('#library')
      if (lib.open) lib.close()
      redraw()
    }
  }

  function openClerkPick(excludeId?: number) {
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

  viewModeBtn.onclick = () => setCatalogMode(!prefs.catalogMode)
  settingCatalogMode.onchange = () => setCatalogMode(settingCatalogMode.checked)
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

  function renderDiagnostics() {
    const list = getDiagnostics()
    if (!list.length) {
      diagSummary.textContent = 'No connection or import issues recorded.'
    } else {
      const latest = list.at(-1)!
      diagSummary.textContent = `${list.length} diagnostic event${list.length === 1 ? '' : 's'} · Latest: ${latest.code} — ${latest.hint}`
    }
  }
  onDiagnosticsChange(renderDiagnostics)
  renderDiagnostics()
  settingPerf.onchange = () => {
    setPerformanceDiagnostics(settingPerf.checked)
    diagReport.hidden = true
  }
  copyDiag.onclick = async () => {
    const reportText = JSON.stringify(buildPrivacySafeReport(Boolean(context)), null, 2)
    diagReport.textContent = reportText
    diagReport.hidden = false
    try {
      await navigator.clipboard?.writeText(reportText)
      diagSummary.textContent = 'Copied privacy-safe diagnostic report to clipboard.'
    } catch {
      diagSummary.textContent = 'Privacy-safe diagnostic report generated below.'
    }
  }
  clearDiag.onclick = () => {
    clearDiagnostics()
    diagReport.hidden = true
    diagReport.textContent = ''
  }

  applyVisualPrefs()
  showShoppers(showPeople)
  people.onclick = () => showShoppers(!showPeople)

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
        el<HTMLDialogElement>('#travel').close()
        clerkDialog.close()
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
          if (prefs.catalogMode) library.browse(false)
        } else library.browse(false)
      },
      (changed) => {
        library.update(changed)
        if (!context || !store) return
        if (hover) highlight()
        if (travel.open) showMap()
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
    if (initialInvite) library.setInvite(initialInvite)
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
    contextLost = false
  const hint = el('#hint')
  let hover: T.Mesh | undefined
  let hoverClerk = false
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
    const origin = store.room(aisle)
    camera.position.set(
      origin.x,
      1.55,
      origin.z +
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

  // Teleport map dialog (M)
  const travel = el<HTMLDialogElement>('#travel')
  const travelCanvas = el<HTMLCanvasElement>('#travel canvas')
  const destinationList = el('#destinations')
  bindBackdropClose(travel)
  function teleportToDemoSection(targetShelf: number) {
    travel.close()
    audio.playEffect('teleport')
    jump(0)
    if (targetShelf && store) {
      const room = store.room(0)
      const rack = store.plan(0).racks[targetShelf]
      if (rack) {
        yaw = rack.angle
        pitch = -0.16
        const distance = 2.32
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
  function teleportToCategory(cat: CategoryDestination) {
    travel.close()
    audio.playEffect('teleport')
    jump(cat.aisle)
    if (store && collection.floor) {
      const loc = collection.floor.locate(cat.firstId)
      const tape = store.find(cat.firstId)
      const rack = store.room(cat.aisle).racks[cat.shelf]
      if (tape && rack && (cat.shelf > 0 || loc.row > 0 || loc.x > -1)) {
        const target = tape.getWorldPosition(new T.Vector3())
        yaw = rack.angle
        const distance = cat.shelf ? 1.86 : 2.1
        camera.position.set(
          target.x + Math.sin(yaw) * distance,
          1.55,
          target.z + Math.cos(yaw) * distance,
        )
        store.move(camera.position, 0, 0)
        const horizontal = Math.hypot(target.x - camera.position.x, target.z - camera.position.z)
        if (horizontal > 0.1) {
          yaw = Math.atan2(camera.position.x - target.x, camera.position.z - target.z)
          pitch = Math.atan2(target.y - camera.position.y, horizontal)
        }
        sync()
        redraw()
      }
    }
    canvas.focus()
  }
  function currentCategory() {
    const floor = collection.floor
    if (!floor || !store) return undefined
    const focused = pick(innerWidth / 2, innerHeight / 2)
    if (focused) {
      const item = floor.items[focused.userData.id]
      if (item) return primaryCategory(item)
    }
    const items = floor.contents(aisle)
    if (!items.length) return undefined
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
    const shelfItem = items.find((item) => floor.locate(item.id).shelf === bestShelf) ?? items[0]!
    return primaryCategory(shelfItem)
  }
  function showMap() {
    if (!store) return
    const mapCtx = travelCanvas.getContext('2d')!
    const floor = collection.floor
    if (!floor) {
      destinationList.classList.remove('categories')
      const plan = store.plan(0)
      const origin = store.room(0)
      const viewer = { x: camera.position.x - origin.x, z: camera.position.z - origin.z, angle: yaw }
      drawMap(mapCtx, plan, viewer)
      const buttons = plan.racks.map((rack, shelf) => {
        const button = document.createElement('button')
        const code = document.createElement('b')
        code.textContent = rack.code
        button.setAttribute('aria-label', rack.label)
        button.append(code, rack.label)
        button.onclick = () => teleportToDemoSection(shelf)
        return button
      })
      destinationList.replaceChildren(...buttons)
      if (!travel.open) travel.showModal()
      return
    }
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
      const activeCode = shelfNames[cat.shelf]?.at(-1)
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
      button.onclick = () => teleportToCategory(cat)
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
  el('.brand').onclick = () => {
    if (prefs.catalogMode) library.browse(false)
    else reset()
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
    if (down || e.button !== 0 || prefs.catalogMode) return
    canvas.setPointerCapture(e.pointerId)
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, moved: false }
    highlight()
  }
  canvas.onpointermove = (e) => {
    if (prefs.catalogMode) return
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
    if (Math.hypot(x - down.x, y - down.y) > 5) down.moved = true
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
    if (!tapped || prefs.catalogMode) return
    tapped = false
    const hit = pick(e.clientX, e.clientY)
    if (hit) {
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
    if (library.active() || e.ctrlKey || e.altKey || e.metaKey) return
    const k = movementKey(e)
    if (e.key === '/') {
      e.preventDefault()
      library.browse(false)
      return
    }
    if (k === 'm' && !prefs.catalogMode) {
      e.preventDefault()
      showMap()
      return
    }
    const activeEl = document.activeElement
    const interactive =
      activeEl instanceof HTMLElement &&
      !!activeEl.closest('a, button, input, select, textarea, [role="button"]')
    if (k === 'enter' && !e.repeat && !interactive && !prefs.catalogMode) {
      e.preventDefault()
      const hit = pick(innerWidth / 2, innerHeight / 2)
      if (hit) library.openTape(hit.userData.id)
      return
    }
    if (k === 'home' && !prefs.catalogMode) {
      e.preventDefault()
      reset()
    }
    if (!prefs.catalogMode) {
      keys.add(k)
      schedule()
    }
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
      else if (!library.active() && !prefs.catalogMode) {
        const hit = pick(innerWidth / 2, innerHeight / 2)
        if (hit) library.openTape(hit.userData.id)
      }
    }
    if (pressed(1)) {
      const openDialog = document.querySelector<HTMLDialogElement>('dialog[open]')
      openDialog?.close()
    }
    if (pressed(2) && !library.active()) library.browse(false)
    if (pressed(3) && !library.active() && !prefs.catalogMode) showMap()
    if (pressed(4) && !library.active() && !prefs.catalogMode) el('#aislePrev').click()
    if (pressed(5) && !library.active() && !prefs.catalogMode) el('#aisleNext').click()

    return { dx, dz, turn, tilt }
  }

  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  let last = 0,
    lastShopperFrame = 0,
    rafId = 0
  let samples = 0,
    elapsed = 0

  function needsLoop() {
    if (contextLost || document.hidden || prefs.catalogMode) return false
    if (dirty) return true
    if (library.active()) return false
    return showPeople || keys.size > 0 || joy.lengthSq() > 0 || gamepadsConnected > 0
  }
  schedule = () => {
    if (rafId || !needsLoop()) return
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
    store = createStore(collection, redraw)
    sync()
    redraw()
  })

  function frame(t: number) {
    rafId = 0
    if (contextLost || prefs.catalogMode) return
    const dt = Math.max(0, Math.min(0.06, (t - last) / 1000))
    last = t
    const gp = pollGamepad()
    if (library.active() && (hover || hoverClerk || keys.size || joy.lengthSq())) {
      keys.clear()
      release()
      highlight()
    }
    const dx = axis('d', 'a') + joy.x + gp.dx,
      dz = axis('s', 'w') + joy.y + gp.dz
    const turn = axis('arrowleft', 'arrowright') + gp.turn,
      tilt = axis('arrowup', 'arrowdown') + gp.tilt
    if (dx || dz || turn || tilt) {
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
        elapsed += dt
        if (++samples === 12) {
          const fps = elapsed > 0 ? samples / elapsed : 60
          const next = T.MathUtils.clamp(
            scale + (fps < 20 ? -0.25 : fps < 32 ? -0.1 : fps > 52 ? 0.05 : 0),
            0.55,
            1,
          )
          const scaled = next !== scale
          recordFrameSample(fps, scaled)
          if (scaled) {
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
  recordStartup(performance.now() - bootStart)
  // Start network timeouts after WebGL has finished compiling the initial scene.
  setupPlex()
  loadPreLoginDiscovery()
  if (initialInvite) library.setInvite(initialInvite)
  else if (prefs.catalogMode && !library.active()) library.browse(false)
  el('#loading').hidden = true
}

start().catch((error) => {
  console.error(error)
  el('#loading p').textContent = 'Couldn’t open the store. Reload to try again.'
})
