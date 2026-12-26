import type { Collection } from './collection'
import { genre, shelfNames } from './floor'
import { saveFavorites } from './remember'
import { el } from './dom'
import { setupViewing } from './viewing'
const pageSize = 48
export function setupLibrary(initial: Collection, jump?: (aisle: number, id?: number) => void) {
  let collection = initial
  const viewing = setupViewing()
  const inspect = el<HTMLDialogElement>('#inspect'),
    library = el<HTMLDialogElement>('#library')
  const input = el<HTMLInputElement>('#field input')
  const directory = el<HTMLSelectElement>('#directory')
  const locate = el('#locate')
  function visit(aisle: number, id?: number) {
    inspect.close()
    library.close()
    jump?.(aisle, id)
  }
  directory.onchange = () => {
    if (directory.value !== '') visit(Number(directory.value))
  }
  const options = new Map<number, HTMLOptionElement>()
  function updateDirectory(changed?: Set<number>) {
    const floor = collection.floor
    directory.hidden = !floor || !jump || !floor.count
    if (directory.hidden || !floor) return
    if (!changed || !directory.length) {
      options.clear()
      directory.replaceChildren(new Option('Aisle directory', ''))
    }
    const indexes = changed ? new Set([...changed].map((id) => floor.aisle(id))) : floor.revisions.keys()
    for (const i of indexes) {
      const items = floor.contents(i)
      let option = options.get(i)
      if (!items.length) {
        option?.remove()
        options.delete(i)
        continue
      }
      if (!option) {
        option = new Option('', String(i))
        let after = i + 1
        while (after < floor.count && changed && !options.has(after)) after++
        directory.add(option, options.get(after) ?? null)
        options.set(i, option)
      }
      const type = items[0].type === 'show' ? 'TV' : 'Movies'
      option.text = `Aisle ${i + 1} · ${type} · ${genre(items)} · ${items[0].title} – ${items.at(-1)!.title}`
    }
  }
  let current = 0,
    onlySaved = false,
    order = collection.order,
    page = 0
  let grid: AbortController | undefined, detail: AbortController | undefined
  const key = (id: number) => (collection.connection ? collection.items[id]?.key : String(id))
  function updateSaved() {
    const active = collection.saved.has(key(current))
    el('#count').textContent = collection.saved.size ? String(collection.saved.size) : ''
    el('#save span').textContent = active ? 'In my list' : 'Add to list'
    el('#save').classList.toggle('saved', active)
    el('#save').setAttribute('aria-pressed', String(active))
  }
  function flip(back: boolean) {
    el('#case').classList.toggle('flipped', back)
    el('#flip span').textContent = back ? 'Show front' : 'Flip case'
    el('.front').setAttribute('aria-hidden', String(back))
    el('.back').setAttribute('aria-hidden', String(!back))
    el('.synopsis').scrollTop = 0
  }
  function openTape(id: number) {
    detail?.abort()
    detail = new AbortController()
    current = id
    const m = collection.items[id]
    const draw = () => {
      const { cover, spine } = collection.tape(id)
      el('.front').style.backgroundImage = 'url(' + cover.image.toDataURL('image/jpeg', 0.93) + ')'
      el('.edge').style.backgroundImage = 'url(' + spine.image.toDataURL('image/jpeg', 0.92) + ')'
    }
    draw()
    collection.posters([id], draw, detail.signal)
    el('.back strong').textContent = el('#inspect h1').textContent = m.title
    locate.hidden = !collection.floor || !jump
    if (collection.floor && jump) {
      const { aisle, shelf, row } = collection.floor.locate(id)
      locate.textContent = `Find on shelf · Aisle ${aisle + 1} · ${shelfNames[shelf]} · Row ${row + 1}`
      locate.onclick = () => visit(aisle, id)
    }
    el('.spec').textContent = el('.meta').textContent = [
      m.year,
      collection.connection && collection.items[id].edition,
      m.genre,
      m.rating,
      m.runtime,
    ]
      .filter(Boolean)
      .join('  ·  ')
    el('.synopsis').textContent = m.summary
    viewing.show(collection, id, detail.signal)
    inspect.scrollTop = 0
    for (const button of ['#prev', '#next']) el(button).hidden = order.length <= 1
    flip(false)
    updateSaved()
    if (!inspect.open) inspect.showModal()
  }
  let displayed: number[] = []
  let matches: number[] = []
  function renderResults(changed?: Set<number>) {
    const results = el('#results')
    const query = input.value.trim().toLowerCase()
    const ids = collection.order.filter((id) => {
      if (onlySaved) return collection.saved.has(key(id))
      if (!query) return true
      const m = collection.items[id]
      return [m.title, m.year, m.genre, collection.connection ? collection.items[id].edition : null]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
    const pages = Math.ceil(ids.length / pageSize)
    page = Math.max(0, Math.min(pages - 1, page))
    const visible = ids.slice(page * pageSize, (page + 1) * pageSize)
    el('#gridPages').hidden = pages <= 1
    el('#gridPages span').textContent = page + 1 + ' / ' + pages
    el<HTMLButtonElement>('#gridPrev').disabled = page === 0
    el<HTMLButtonElement>('#gridNext').disabled = page === pages - 1
    matches = ids
    if (
      changed &&
      visible.length === displayed.length &&
      visible.every((id, i) => id === displayed[i] && !changed.has(id))
    )
      return
    displayed = visible
    grid?.abort()
    grid = new AbortController()
    results.replaceChildren()
    const images = new Map<number, HTMLImageElement>()
    const draw = (id: number) => {
      images.get(id)!.src = collection.tape(id).cover.image.toDataURL('image/jpeg', 0.87)
    }
    visible.forEach((id) => {
      const button = document.createElement('button')
      const img = new Image()
      images.set(id, img)
      draw(id)
      img.alt = ''
      button.append(img, collection.items[id].title)
      if (collection.connection) {
        const item = collection.items[id]
        const note = document.createElement('small')
        note.textContent = [item.year, item.edition].filter(Boolean).join(' · ')
        if (note.textContent) button.append(note)
      }
      button.onclick = () => {
        order = matches
        openTape(id)
      }
      results.append(button)
    })
    collection.posters(visible, draw, grid.signal)
    if (!changed) library.scrollTop = 0
    if (!ids.length) {
      const p = document.createElement('p')
      p.textContent = onlySaved
        ? 'Pick up a tape and select “Add to list” to save it here.'
        : 'No tapes found. Try another title or genre.'
      results.append(p)
    }
  }
  function browse(list: boolean) {
    onlySaved = list
    input.value = ''
    page = 0
    el('#field').hidden = list
    el('#library h1').textContent = list ? 'My List' : 'Search tapes'
    el('#sessionNote').textContent = collection.remember
      ? 'Saved on this device for this server.'
      : 'Saved for this tab’s session.'
    el('#sessionNote').hidden = !collection.server || !list
    el('#catalogTools').hidden = !collection.connection || list
    updateDirectory()
    renderResults()
    library.showModal()
    if (!list) input.focus()
  }
  const toggle = () => flip(!el('#case').classList.contains('flipped'))
  const skip = (d: number) => openTape(order[(order.indexOf(current) + d + order.length) % order.length])
  el('#flip').onclick = el('#case').onclick = toggle
  el('#save').onclick = () => {
    const saved = collection.saved,
      id = key(current)
    if (saved.has(id)) saved.delete(id)
    else saved.add(id)
    if (
      collection.connection &&
      collection.remember &&
      !saveFavorites(collection.connection.server.clientIdentifier, saved)
    ) {
      el('#sessionNote').textContent = 'Browser storage is full. This change is saved for this tab only.'
    }
    if (!collection.server)
      try {
        localStorage.setItem('aisle95:list', JSON.stringify([...saved].map(Number)))
      } catch {}
    updateSaved()
  }
  el('#prev').onclick = () => skip(-1)
  el('#next').onclick = () => skip(1)
  el('#gridPrev').onclick = () => {
    page--
    renderResults()
  }
  el('#gridNext').onclick = () => {
    page++
    renderResults()
  }
  el('#return').onclick = el('#inspect .close').onclick = () => inspect.close()
  el('#library .close').onclick = () => library.close()
  inspect.onclose = () => {
    if (inspect.open) return
    detail?.abort()
    order = collection.order
    if (library.open && onlySaved) renderResults()
  }
  library.onclose = () => {
    if (library.open) return
    grid?.abort()
    options.clear()
    directory.replaceChildren()
    el('#results').replaceChildren()
  }
  inspect.onclick = (e) => {
    if (e.target === inspect) inspect.close()
  }
  library.onclick = (e) => {
    if (e.target !== library) return
    const r = library.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      library.close()
  }
  inspect.onkeydown = (e) => {
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
    if (e.key === 'ArrowRight') skip(1)
    if (e.key === 'ArrowLeft') skip(-1)
    if (e.key.toLowerCase() === 'f') toggle()
  }
  el('#openDirectory').onclick = () => {
    browse(false)
    directory.focus()
  }
  el('#search').onclick = () => browse(false)
  el('#list').onclick = () => browse(true)
  input.oninput = () => {
    page = 0
    renderResults()
  }
  updateSaved()
  return {
    openTape,
    browse,
    active: () => !!document.querySelector('dialog[open]'),
    update(changed: Set<number>) {
      if (inspect.open && changed.has(current)) {
        if (collection.items[current]) openTape(current)
        else inspect.close()
      }
      if (library.open) {
        updateDirectory(changed)
        renderResults(changed)
        if (inspect.open) order = matches.includes(current) ? matches : collection.order
      }
      updateSaved()
    },
    setCollection(next: Collection) {
      collection = next
      current = 0
      order = next.order
      updateSaved()
    },
  }
}
