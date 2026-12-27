import type { Collection } from './collection'
import type { Movie } from './catalog'
import { matchPopularInLibrary, type DiscoveryTitle, type PopularMatch } from './discovery'
import { createInviteLink, matchInviteInCollection, type ShelfInvite } from './invite'
import type { PlexMovie } from './plex'
import { alphabetical, categorySummary, mediaLabel, primaryCategory, type Floor } from './floor'
import { clearFavorites, saveFavorites } from './remember'
import { el } from './dom'
import { setupViewing } from './viewing'

export function fillDirectory(select: HTMLSelectElement, floor: Floor) {
  const options = [new Option('Aisle directory', '')]
  for (let i = 0; i < floor.count; i++) {
    const items = floor.contents(i)
    if (!items.length) continue
    const first = items[0]!
    const last = items.at(-1)!
    const span = first === last ? first.title : `${first.title} – ${last.title}`
    options.push(
      new Option(
        `Aisle ${i + 1} · ${categorySummary(items)} · ${mediaLabel(items)} · ${span}`,
        String(i),
      ),
    )
  }
  select.replaceChildren(...options)
}

const pageSize = 48

type LibraryTab = 'all' | 'popular' | 'continue' | 'recent' | 'collections' | 'picks' | 'invite' | 'list'

type SortMode = 'category-asc' | 'title-asc' | 'title-desc' | 'year-desc' | 'recent' | 'rating'

function isPlexMovie(item: Movie | DiscoveryTitle | PlexMovie): item is PlexMovie {
  return 'key' in item && 'type' in item
}

function isDiscoveryTitle(item: Movie | DiscoveryTitle | PlexMovie): item is DiscoveryTitle {
  return 'stableId' in item && 'category' in item
}

export function setupLibrary(
  initial: Collection,
  jump?: (aisle: number, id?: number) => void,
  onEffect?: (kind: 'pickup' | 'flip') => void,
) {
  let collection = initial
  let activeInvite: ShelfInvite | undefined
  const viewing = setupViewing()
  const inspect = el<HTMLDialogElement>('#inspect'),
    library = el<HTMLDialogElement>('#library')
  const input = el<HTMLInputElement>('#field input')
  const directory = el<HTMLSelectElement>('#directory')
  const locate = el('#locate')
  const tabsBar = el('#libraryTabs')
  const filtersBar = el('#libraryFilters')
  const sortSelect = el<HTMLSelectElement>('#sortBy')
  const typeSelect = el<HTMLSelectElement>('#filterType')
  const watchedSelect = el<HTMLSelectElement>('#filterWatched')
  const genreSelect = el<HTMLSelectElement>('#filterGenre')
  const sectionSelect = el<HTMLSelectElement>('#filterSection')
  const collectionSelect = el<HTMLSelectElement>('#filterCollection')
  const discoveryBanner = el('#discoveryBanner')
  const clearListBtn = el<HTMLButtonElement>('#clearList')
  const shareInviteBtn = el<HTMLButtonElement>('#shareInvite')
  const inviteOutput = el('#inviteOutput')
  const tapeBadge = el('#tapeBadge')

  const searchIndex = new WeakMap<Movie | DiscoveryTitle | PlexMovie, string>()
  function haystack(item: Movie | DiscoveryTitle | PlexMovie) {
    let text = searchIndex.get(item)
    if (text === undefined) {
      const edition = 'edition' in item ? item.edition : undefined
      const network = isDiscoveryTitle(item) ? item.network : undefined
      const collections = isPlexMovie(item) ? item.collections?.join(' ') : undefined
      text = [item.title, item.year, item.genre, edition, network, collections]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      searchIndex.set(item, text)
    }
    return text
  }

  function visit(aisle: number, id?: number) {
    inspect.close()
    library.close()
    jump?.(aisle, id)
  }
  directory.onchange = () => {
    if (directory.value !== '') visit(Number(directory.value))
  }
  function updateDirectory() {
    const floor = collection.floor
    directory.hidden = !floor || !jump || !floor.count
    if (directory.hidden || !floor) return
    fillDirectory(directory, floor)
  }

  let current = collection.order[0] ?? 0,
    activeTab: LibraryTab = 'all',
    order = collection.order,
    page = 0
  let grid: AbortController | undefined, detail: AbortController | undefined
  let popularMap = new Map<number, PopularMatch>()

  const key = (id: number): string | undefined => collection.stableKey(id)

  function isSectionEnabled(item: Movie | DiscoveryTitle | PlexMovie) {
    const disabled = collection.branding?.disabledSections
    if (!disabled?.size || !isPlexMovie(item) || !item.sectionKey) return true
    return !disabled.has(item.sectionKey)
  }

  function updateSaved() {
    const idKey = key(current)
    const active = idKey !== undefined && collection.saved.has(idKey)
    const count = collection.connection
      ? collection.saved.size
      : collection.order.filter((id) => {
          const k = key(id)
          return k !== undefined && collection.saved.has(k)
        }).length
    el('#count').textContent = count ? String(count) : ''
    el('#save span').textContent = active ? 'In my list' : 'Add to list'
    el('#save').classList.toggle('saved', active)
    el('#save').setAttribute('aria-pressed', String(active))
    clearListBtn.hidden = activeTab !== 'list' || !count
    shareInviteBtn.hidden = activeTab !== 'list' || !count
  }

  function flip(back: boolean, silent = false) {
    el('#case').classList.toggle('flipped', back)
    el('#flip span').textContent = back ? 'Show front' : 'Flip case'
    el('.front').setAttribute('aria-hidden', String(back))
    el('.back').setAttribute('aria-hidden', String(!back))
    el('.synopsis').scrollTop = 0
    if (!silent) onEffect?.('flip')
  }

  function updateLocation(id: number) {
    locate.hidden = !collection.floor || !jump
    if (collection.floor && jump) {
      const { aisle, row } = collection.floor.locate(id)
      const item = collection.items[id]
      const cat = item && isPlexMovie(item) ? primaryCategory(item) : ''
      locate.textContent =
        `Find on shelf · Aisle ${aisle + 1}` + (cat ? ` · ${cat}` : '') + ` · Row ${row + 1}`
      locate.onclick = () => visit(aisle, id)
    }
  }

  function openTape(id: number) {
    const m = collection.items[id]
    if (!m) return
    onEffect?.('pickup')
    const nextDetail = new AbortController()
    const prevDetail = detail
    detail = nextDetail
    current = id
    const tape = collection.tape(id)
    // Inspectors own the high-resolution front. Copy shared canvases so a
    // second view can never move the original out of its current parent.
    const front = el('.front')
    const edge = el('.edge')
    const large = collection.largeCover?.(id, 416, nextDetail.signal, () => {})
    function display(parent: HTMLElement, source: HTMLCanvasElement) {
      const canvas = document.createElement('canvas')
      canvas.width = source.width
      canvas.height = source.height
      canvas.getContext('2d')?.drawImage(source, 0, 0)
      parent.replaceChildren(canvas)
    }
    if (large) front.replaceChildren(large.image)
    else display(front, tape.cover.image)
    display(edge, tape.spine.image)
    collection.posters([id], () => {}, nextDetail.signal)
    prevDetail?.abort()
    el('.back strong').textContent = el('#inspect h1').textContent = m.title
    updateLocation(id)
    const badgeParts: string[] = []
    if (isDiscoveryTitle(m)) {
      badgeParts.push(m.mediaType === 'show' ? 'Featured series' : 'Featured movie')
    } else if (isPlexMovie(m)) {
      if (m.offset > 0) badgeParts.push('In Progress')
      else if (m.watched) badgeParts.push('Watched')
      if (m.ratingScore) badgeParts.push(`★ ${m.ratingScore.toFixed(1)}`)
      if (m.collections?.length) badgeParts.push(m.collections.slice(0, 2).join(' · '))
    }
    tapeBadge.textContent = badgeParts.join(' · ')
    tapeBadge.hidden = !badgeParts.length
    el('.spec').textContent = el('.meta').textContent = [
      m.year,
      isPlexMovie(m) ? m.edition : undefined,
      m.genre,
      m.rating,
      m.runtime,
    ]
      .filter(Boolean)
      .join('  ·  ')
    el('.synopsis').textContent = m.summary
    viewing.show(collection, id, nextDetail.signal)
    inspect.scrollTop = 0
    const connected = !!collection.connection
    el('#save').hidden = !connected
    el('#tapeSignIn').hidden = connected
    for (const button of ['#prev', '#next']) el(button).hidden = !connected || order.length <= 1
    flip(false, true)
    updateSaved()
    if (!inspect.open) inspect.showModal()
  }

  function populateFilterOptions() {
    if (!collection.connection) {
      filtersBar.hidden = true
      return
    }
    filtersBar.hidden = activeTab === 'list'
    const genres = new Set<string>()
    const sections = new Map<string, string>()
    const collections = new Set<string>()
    for (const id of collection.order) {
      const item = collection.items[id]
      if (!item || !isSectionEnabled(item)) continue
      for (const g of item.genre.split(' / ')) {
        if (g.trim()) genres.add(g.trim())
      }
      if (item.sectionKey && item.sectionTitle) sections.set(item.sectionKey, item.sectionTitle)
      if (item.collections) for (const c of item.collections) collections.add(c)
    }

    const prevGenre = genreSelect.value
    genreSelect.replaceChildren(
      new Option('All genres', ''),
      ...[...genres].sort((a, b) => a.localeCompare(b)).map((g) => new Option(g, g)),
    )
    if (genres.has(prevGenre)) genreSelect.value = prevGenre

    const prevSection = sectionSelect.value
    sectionSelect.hidden = sections.size <= 1
    sectionSelect.replaceChildren(
      new Option('All libraries', ''),
      ...[...sections.entries()].map(([k, title]) => new Option(title, k)),
    )
    if (sections.has(prevSection)) sectionSelect.value = prevSection

    const prevColl = collectionSelect.value
    collectionSelect.hidden = !collections.size && activeTab !== 'collections'
    collectionSelect.replaceChildren(
      new Option('All collections', ''),
      ...[...collections].sort((a, b) => a.localeCompare(b)).map((c) => new Option(c, c)),
    )
    if (collections.has(prevColl)) collectionSelect.value = prevColl
  }

  function renderTabs() {
    tabsBar.replaceChildren()
    const defs: [LibraryTab, string][] = collection.connection
      ? [
          ['all', 'All'],
          ['popular', 'Most Popular'],
          ['continue', 'Continue Watching'],
          ['recent', 'Recently Added'],
          ['collections', 'Collections'],
          ['picks', 'Staff Picks'],
          ...(activeInvite ? ([['invite', 'Shared Invite']] as [LibraryTab, string][]) : []),
          ['list', 'My List'],
        ]
      : []
    tabsBar.hidden = !defs.length
    for (const [tab, label] of defs) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.role = 'tab'
      btn.dataset.tab = tab
      btn.textContent = label
      btn.setAttribute('aria-selected', String(activeTab === tab))
      btn.classList.toggle('active', activeTab === tab)
      btn.onclick = () => {
        activeTab = tab
        page = 0
        updateLibraryChrome()
        renderResults()
      }
      tabsBar.append(btn)
    }
  }

  function updateLibraryChrome() {
    const isList = activeTab === 'list'
    el('#field').hidden = isList || !collection.connection
    const titles: Record<LibraryTab, string> = {
      all: collection.connection
        ? 'Search titles'
        : collection.discovery
          ? collection.label
          : 'Preview movies',
      popular: 'Most Popular',
      continue: 'Continue Watching',
      recent: 'Recently Added',
      collections: 'Collections',
      picks: 'Staff Picks',
      invite: activeInvite?.label ?? 'Shared Invite',
      list: 'My List',
    }
    el('#library h1').textContent = titles[activeTab]
    const accountLabel = collection.accountName ? ` (${collection.accountName})` : ''
    el('#sessionNote').textContent = collection.saveList
      ? `Saved on this device for this server${accountLabel}.`
      : `Saved for this tab’s session${accountLabel}.`
    el('#sessionNote').hidden = !collection.connection || !isList
    inviteOutput.hidden = true
    el('#catalogTools').hidden = !collection.connection || isList
    filtersBar.hidden = !collection.connection || isList
    for (const btn of tabsBar.querySelectorAll<HTMLButtonElement>('button[role="tab"]')) {
      const selected = btn.dataset.tab === activeTab
      btn.setAttribute('aria-selected', String(selected))
      btn.classList.toggle('active', selected)
    }
    updateSaved()
  }

  function computeStaffPicks(enabledIds: number[]): { ids: number[]; note: string } {
    if (!collection.connection) return { ids: [], note: '' }
    const plexItems = collection.items
    const genreAffinity = new Map<string, number>()
    for (const id of enabledIds) {
      const item = plexItems[id]
      if (!item) continue
      const saved = collection.saved.has(item.key)
      const weight = (saved ? 3 : 0) + (item.watched ? 2 : 0) + (item.offset > 0 ? 2 : 0)
      if (!weight) continue
      for (const g of item.genre.split(' / ')) {
        const tag = g.trim()
        if (tag && tag !== 'Movie' && tag !== 'TV') {
          genreAffinity.set(tag, (genreAffinity.get(tag) ?? 0) + weight)
        }
      }
    }
    const topGenres = [...genreAffinity.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([g]) => g)
    const unwatched = enabledIds.filter((id) => {
      const item = plexItems[id]
      return item && !item.watched && item.offset === 0
    })
    const pool = unwatched.length ? unwatched : enabledIds
    const scored = pool.map((id) => {
      const item = plexItems[id]!
      let score = item.ratingScore ?? 0
      for (const g of item.genre.split(' / ')) {
        score += (genreAffinity.get(g.trim()) ?? 0) * 1.5
      }
      if (item.addedAt) score += 0.25
      return { id, score }
    })
    scored.sort((a, b) => b.score - a.score)
    const note = topGenres.length
      ? `Personalized unwatched picks based on your ${topGenres.join(', ')} history and list.`
      : 'Staff Picks highlight top-rated unwatched titles in your library.'
    return { ids: scored.slice(0, 48).map((s) => s.id), note }
  }

  let displayed: number[] = []
  let matches: number[] = []

  let candidates: number[] = []
  let searchMatches: number[] = []
  let displayedTab: LibraryTab | undefined
  let thumbnails = new Map<number, HTMLCanvasElement>()

  function filteredOrder() {
    let bannerText = ''
    popularMap.clear()

    const enabledIds = collection.order.filter((id) => {
      const m = collection.items[id]
      return !!m && isSectionEnabled(m)
    })

    let baseIds: number[] = enabledIds

    if (activeTab === 'list') {
      baseIds = enabledIds.filter((id) => {
        const idKey = key(id)
        return idKey !== undefined && collection.saved.has(idKey)
      })
    } else if (activeTab === 'invite' && activeInvite) {
      baseIds = matchInviteInCollection(collection, activeInvite).filter((id) => {
        const item = collection.items[id]
        return !!item && isSectionEnabled(item)
      })
      bannerText = `Shared invite “${activeInvite.label}” — showing ${baseIds.length} title${baseIds.length === 1 ? '' : 's'} available in your store. No Plex credentials or inaccessible titles are shared.`
    } else if (collection.connection) {
      const plexItems = collection.items
      if (activeTab === 'popular') {
        const popular = matchPopularInLibrary(plexItems, enabledIds)
        for (const match of popular.matches) popularMap.set(match.id, match)
        baseIds = popular.matches.map((m) => m.id)
        if (popular.matches.length) {
          const directCount = popular.guidMatches + popular.titleMatches
          bannerText =
            directCount > 0
              ? `Matched ${directCount} popular title${directCount === 1 ? '' : 's'} in your library locally (${popular.source})${popular.fallbackUsed ? ' + top-rated backfill' : ''}.`
              : 'Showing highest-rated titles from your Plex library (no direct matches in the current popularity list).'
        } else {
          bannerText = 'No popularity matches found in this library yet.'
        }
      } else if (activeTab === 'continue') {
        baseIds = enabledIds
          .filter((id) => (plexItems[id]?.offset ?? 0) > 0)
          .sort((a, b) => (plexItems[b]?.lastViewedAt ?? 0) - (plexItems[a]?.lastViewedAt ?? 0))
        bannerText = baseIds.length
          ? 'Pick up right where you left off.'
          : 'No in-progress titles reported by Plex.'
      } else if (activeTab === 'recent') {
        baseIds = [...enabledIds].sort(
          (a, b) => (plexItems[b]?.addedAt ?? 0) - (plexItems[a]?.addedAt ?? 0),
        )
        bannerText = 'Sorted by most recently added to your Plex server.'
      } else if (activeTab === 'collections') {
        const chosen = collectionSelect.value
        baseIds = enabledIds.filter((id) => {
          const cols = plexItems[id]?.collections
          if (!cols?.length) return false
          return !chosen || cols.includes(chosen)
        })
        bannerText = baseIds.length
          ? chosen
            ? `Plex Collection: ${chosen}`
            : 'Titles organized into Plex Collections on this server.'
          : 'No Plex Collections metadata found on this server.'
      } else if (activeTab === 'picks') {
        const picks = computeStaffPicks(enabledIds)
        baseIds = picks.ids
        bannerText = picks.note
      }
    }

    // Apply search and filter controls.
    const mediaFilter = collection.connection ? typeSelect.value : 'all'
    const watchedFilter = collection.connection ? watchedSelect.value : 'all'
    const genreFilter = collection.connection ? genreSelect.value : ''
    const sectionFilter = collection.connection ? sectionSelect.value : ''
    const collectionFilter =
      collection.connection && activeTab !== 'collections' ? collectionSelect.value : ''

    const ids = baseIds.filter((id) => {
      const m = collection.items[id]
      if (!m) return false
      if (collection.connection && activeTab !== 'list' && isPlexMovie(m)) {
        if (mediaFilter !== 'all' && m.type !== mediaFilter) return false
        if (watchedFilter === 'unwatched' && (m.watched || m.offset > 0)) return false
        if (watchedFilter === 'in-progress' && m.offset <= 0) return false
        if (watchedFilter === 'watched' && !m.watched) return false
        if (genreFilter && !m.genre.split(' / ').includes(genreFilter)) return false
        if (sectionFilter && m.sectionKey !== sectionFilter) return false
        if (collectionFilter && !m.collections?.includes(collectionFilter)) return false
      }
      return true
    })

    // Apply explicit sort (skip overriding ranked order on Most Popular / Continue / Recent / Picks unless user picked a non-default sort).
    const sortMode = (collection.connection ? sortSelect.value : 'category-asc') as SortMode
    const preserveSpecialOrder =
      (activeTab === 'popular' ||
        activeTab === 'continue' ||
        activeTab === 'recent' ||
        activeTab === 'picks') &&
      sortMode === 'category-asc'
    if (collection.connection && activeTab !== 'list' && !preserveSpecialOrder) {
      const plexItems = collection.items
      if (sortMode === 'title-asc') {
        ids.sort((a, b) => alphabetical(plexItems[a]?.title ?? '', plexItems[b]?.title ?? ''))
      } else if (sortMode === 'title-desc') {
        ids.sort((a, b) => alphabetical(plexItems[b]?.title ?? '', plexItems[a]?.title ?? ''))
      } else if (sortMode === 'year-desc') {
        ids.sort((a, b) => Number(plexItems[b]?.year || 0) - Number(plexItems[a]?.year || 0))
      } else if (sortMode === 'recent') {
        ids.sort((a, b) => (plexItems[b]?.addedAt ?? 0) - (plexItems[a]?.addedAt ?? 0))
      } else if (sortMode === 'rating') {
        ids.sort((a, b) => (plexItems[b]?.ratingScore ?? 0) - (plexItems[a]?.ratingScore ?? 0))
      }
    }

    discoveryBanner.textContent = bannerText
    discoveryBanner.hidden = !bannerText

    return ids
  }

  // The tab, filters and sort order stay fixed while typing or paging.
  function renderResults(changed?: Set<number>, reuse = false) {
    const results = el('#results')
    if (!reuse) candidates = filteredOrder()
    const query = activeTab === 'list' ? '' : input.value.trim().toLowerCase()
    const ids = query ? searchMatches : candidates
    if (query) {
      let count = 0
      for (const id of candidates) {
        const item = collection.items[id]
        if (item && haystack(item).includes(query)) ids[count++] = id
      }
      ids.length = count
    }
    const pages = Math.ceil(ids.length / pageSize)
    page = Math.max(0, Math.min(pages - 1, page))
    const visible = ids.slice(page * pageSize, (page + 1) * pageSize)
    el('#gridPages').hidden = pages <= 1
    el('#gridPages span').textContent = page + 1 + ' / ' + pages
    el<HTMLButtonElement>('#gridPrev').disabled = page === 0
    el<HTMLButtonElement>('#gridNext').disabled = page === pages - 1
    matches = ids
    if (
      (reuse || changed) &&
      grid &&
      visible.length > 0 &&
      displayedTab === activeTab &&
      activeTab !== 'popular' &&
      visible.length === displayed.length &&
      visible.every((id, i) => id === displayed[i] && !changed?.has(id))
    )
      return
    displayedTab = activeTab
    displayed = visible
    const prevGrid = grid
    const nextGrid = new AbortController()
    grid = nextGrid
    results.replaceChildren()
    const previous = thumbnails
    const images = new Map<number, HTMLCanvasElement>()
    thumbnails = images
    const draw = (id: number) => {
      const img = images.get(id)
      if (!img) return
      img.getContext('2d')?.drawImage(collection.tape(id).cover.image, 0, 0, img.width, img.height)
    }
    visible.forEach((id) => {
      const item = collection.items[id]
      if (!item) return
      const button = document.createElement('button')
      button.dir = 'auto'
      const existing = changed?.has(id) ? undefined : previous.get(id)
      const img = existing ?? document.createElement('canvas')
      images.set(id, img)
      if (!existing) {
        img.width = 160
        img.height = 240
        img.setAttribute('aria-hidden', 'true')
        draw(id)
      }
      button.append(img, item.title)
      if (isPlexMovie(item)) {
        const pop = activeTab === 'popular' ? popularMap.get(id) : undefined
        const statusLabel = item.offset > 0 ? 'In progress' : item.watched ? 'Watched' : ''
        const parts = [pop ? `#${pop.rank}` : '', item.year, item.edition, statusLabel].filter(Boolean)
        if (parts.length) {
          const note = document.createElement('small')
          note.textContent = parts.join(' · ')
          button.append(note)
        }
      } else if (isDiscoveryTitle(item)) {
        const note = document.createElement('small')
        note.textContent = item.year
        if (item.year) button.append(note)
      }
      button.onclick = () => {
        order = matches
        openTape(id)
      }
      results.append(button)
    })
    // Register the new page's artwork references before releasing the previous page so shared covers stay cached.
    collection.posters(visible, draw, nextGrid.signal)
    prevGrid?.abort()
    if (!changed) library.scrollTop = 0
    if (!ids.length) {
      const p = document.createElement('p')
      p.textContent =
        activeTab === 'list'
          ? 'Open a title and select “Add to list” to save it here.'
          : activeTab === 'continue'
            ? 'No titles currently in progress.'
            : activeTab === 'collections'
              ? 'No Plex collections match the current filter.'
              : 'No titles found. Try another title, genre or filter.'
      results.append(p)
    }
  }

  function browse(list: boolean, tab?: LibraryTab) {
    activeTab = tab ?? (list ? 'list' : 'all')
    input.value = ''
    page = 0
    if (!list) {
      sortSelect.value = 'category-asc'
      typeSelect.value = 'all'
      watchedSelect.value = 'all'
      genreSelect.value = ''
      sectionSelect.value = ''
      collectionSelect.value = ''
    }
    renderTabs()
    populateFilterOptions()
    updateLibraryChrome()
    updateDirectory()
    renderResults()
    if (!library.open) library.showModal()
    if (activeTab === 'all' && collection.connection) input.focus()
  }

  const toggle = () => flip(!el('#case').classList.contains('flipped'))
  const skip = (d: number) => {
    if (!collection.connection || order.length <= 1) return
    const nextId = order[(order.indexOf(current) + d + order.length) % order.length]
    if (nextId !== undefined) openTape(nextId)
  }
  el('#flip').onclick = el('#case').onclick = toggle
  el('#save').onclick = () => {
    if (!collection.connection) return
    const saved = collection.saved,
      id = key(current)
    if (id === undefined) return
    if (saved.has(id)) saved.delete(id)
    else saved.add(id)
    if (
      collection.saveList &&
      !saveFavorites(collection.connection.server.clientIdentifier, saved, collection.accountId)
    ) {
      el('#sessionNote').textContent = 'Browser storage is full. This change is saved for this tab only.'
    }
    updateSaved()
  }
  clearListBtn.onclick = () => {
    if (!collection.connection) return
    collection.saved.clear()
    clearFavorites(collection.connection.server.clientIdentifier, collection.accountId)
    updateSaved()
    renderResults()
  }
  shareInviteBtn.onclick = async () => {
    const url = createInviteLink(collection, 'Shared Shelf')
    inviteOutput.textContent =
      'Privacy-safe invite link (contains only public IDs/titles — no Plex credentials or server info): ' +
      url
    inviteOutput.hidden = false
    try {
      await navigator.clipboard?.writeText(url)
      inviteOutput.textContent =
        'Copied privacy-safe invite link! Recipients only see titles present in their own library.'
    } catch {
      // Clipboard may be unavailable; link text remains visible to copy manually.
    }
  }
  el('#prev').onclick = () => skip(-1)
  el('#next').onclick = () => skip(1)
  el('#gridPrev').onclick = () => {
    page--
    renderResults(undefined, true)
  }
  el('#gridNext').onclick = () => {
    page++
    renderResults(undefined, true)
  }
  for (const control of [
    sortSelect,
    typeSelect,
    watchedSelect,
    genreSelect,
    sectionSelect,
    collectionSelect,
  ]) {
    control.onchange = () => {
      page = 0
      renderResults()
    }
  }
  el('#return').onclick = el('#inspect .close').onclick = () => inspect.close()
  el('#library .close').onclick = () => library.close()
  inspect.onclose = () => {
    if (inspect.open) return
    detail?.abort()
    detail = undefined
    el('.front').replaceChildren()
    el('.edge').replaceChildren()
    order = collection.order
    if (library.open && (activeTab === 'list' || activeTab === 'picks')) renderResults()
  }
  library.onclose = () => {
    if (library.open) return
    grid?.abort()
    grid = undefined
    displayed = []
    thumbnails.clear()
    candidates = matches = []
    searchMatches = []
    directory.replaceChildren()
    el('#results').replaceChildren()
  }
  let inspectBackdropDown = false
  inspect.onpointerdown = (e) => {
    inspectBackdropDown = e.target === inspect
  }
  inspect.onclick = (e) => {
    if (inspectBackdropDown && e.target === inspect) inspect.close()
    inspectBackdropDown = false
  }
  let libraryBackdropDown = false
  library.onpointerdown = (e) => {
    libraryBackdropDown = e.target === library
  }
  library.onclick = (e) => {
    const startedOnBackdrop = libraryBackdropDown
    libraryBackdropDown = false
    if (!startedOnBackdrop || e.target !== library) return
    const r = library.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      library.close()
  }
  inspect.onkeydown = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      skip(1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      skip(-1)
    } else if (e.key.toLowerCase() === 'f') {
      toggle()
    }
  }
  el('#openDirectory').onclick = () => {
    browse(false)
    directory.focus()
  }
  el('#search').onclick = () => browse(false)
  el('#list').onclick = () => browse(true)
  input.oninput = () => {
    page = 0
    renderResults(undefined, true)
  }
  updateSaved()
  return {
    openTape,
    browse,
    setInvite(invite?: ShelfInvite) {
      activeInvite = invite
      if (invite) browse(false, 'invite')
    },
    active: () => !!document.querySelector('dialog[open]'),
    update(changed: Set<number>) {
      if (inspect.open && changed.has(current)) {
        if (collection.items[current]) openTape(current)
        else inspect.close()
      } else if (inspect.open) {
        updateLocation(current)
      }
      if (library.open) {
        populateFilterOptions()
        updateDirectory()
        renderResults(changed)
        if (inspect.open) order = matches.includes(current) ? matches : collection.order
      }
      updateSaved()
    },
    setCollection(next: Collection) {
      detail?.abort()
      detail = undefined
      grid?.abort()
      grid = undefined
      displayed = []
      thumbnails.clear()
      candidates = matches = []
      searchMatches = []
      if (inspect.open) inspect.close()
      collection = next
      current = next.order[0] ?? 0
      order = next.order
      activeTab = 'all'
      if (library.open) {
        renderTabs()
        populateFilterOptions()
        updateLibraryChrome()
        updateDirectory()
        renderResults()
      }
      updateSaved()
    },
  }
}
