import { catalog, featured } from './catalog'
import type { loadCovers } from './art'

export const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
export function setupLibrary(art: Awaited<ReturnType<typeof loadCovers>>) {
  const inspect = el<HTMLDialogElement>('#inspect'),
    library = el<HTMLDialogElement>('#library')
  const input = el<HTMLInputElement>('#field input')
  const saved = new Set<number>()
  try {
    const ids: unknown = JSON.parse(localStorage.getItem('aisle95:list') || '[]')
    if (Array.isArray(ids)) for (const id of ids) if (catalog[id]) saved.add(id)
  } catch {}
  const imgs = art.map((a) => ({
    front: a.cover.image.toDataURL('image/jpeg', 0.93),
    edge: a.spine.image.toDataURL('image/jpeg', 0.92),
  }))
  let current = 0,
    onlySaved = false,
    order = featured
  function updateSaved() {
    const active = saved.has(current)
    el('#count').textContent = saved.size ? String(saved.size) : ''
    el('#save span').textContent = active ? 'In my list' : 'Add to list'
    el('#save').classList.toggle('saved', active)
    el('#save').setAttribute('aria-pressed', String(active))
  }
  function flip(back: boolean) {
    el('#case').classList.toggle('flipped', back)
    el('#flip span').textContent = back ? 'Show front' : 'Flip case'
    el('.front').setAttribute('aria-hidden', String(back))
    el('.back').setAttribute('aria-hidden', String(!back))
  }
  function openTape(id: number) {
    current = id
    const m = catalog[id]
    el('.front').style.backgroundImage = 'url(' + imgs[id].front + ')'
    el('.edge').style.backgroundImage = 'url(' + imgs[id].edge + ')'
    el('.back strong').textContent = el('#inspect h1').textContent = m.title
    el('.spec').textContent = el('.meta').textContent = [m.year, m.genre, m.rating, m.runtime].join(
      '  ·  ',
    )
    el('.synopsis').textContent = m.summary
    for (const button of ['#prev', '#next']) el(button).hidden = order.length <= 1
    flip(false)
    updateSaved()
    if (!inspect.open) inspect.showModal()
  }
  function renderResults() {
    const results = el('#results')
    results.replaceChildren()
    const query = input.value.trim().toLowerCase()
    const ids = onlySaved
      ? [...saved]
      : featured.filter((id) =>
          (catalog[id].title + ' ' + catalog[id].genre).toLowerCase().includes(query),
        )
    ids.forEach((id) => {
      const button = document.createElement('button')
      const img = new Image()
      img.src = imgs[id].front
      img.alt = ''
      button.append(img, catalog[id].title)
      button.onclick = () => {
        order = ids
        openTape(id)
      }
      results.append(button)
    })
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
    el('#field').hidden = list
    el('#library h1').textContent = list ? 'My List' : 'Search tapes'
    renderResults()
    library.showModal()
    if (!list) input.focus()
  }
  const toggle = () => flip(!el('#case').classList.contains('flipped'))
  const skip = (d: number) => openTape(order[(order.indexOf(current) + d + order.length) % order.length])
  el('#flip').onclick = el('#case').onclick = toggle
  el('#save').onclick = () => {
    if (saved.has(current)) saved.delete(current)
    else saved.add(current)
    try {
      localStorage.setItem('aisle95:list', JSON.stringify([...saved]))
    } catch {}
    updateSaved()
  }
  el('#prev').onclick = () => skip(-1)
  el('#next').onclick = () => skip(1)
  el('#return').onclick = el('#inspect .close').onclick = () => inspect.close()
  el('#library .close').onclick = () => library.close()
  inspect.onclose = () => {
    order = featured
    if (library.open && onlySaved) renderResults()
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
    if (e.key === 'ArrowRight') skip(1)
    if (e.key === 'ArrowLeft') skip(-1)
    if (e.key.toLowerCase() === 'f') toggle()
  }
  el('#search').onclick = () => browse(false)
  el('#list').onclick = () => browse(true)
  input.oninput = renderResults
  updateSaved()
  return { openTape, browse, active: () => inspect.open || library.open }
}
