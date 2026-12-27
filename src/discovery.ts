import type { Movie } from './catalog'
import type { PlexMovie } from './plex'

export type DiscoveryKind = 'trending' | 'coming-soon'

export type DiscoveryTitle = Movie & {
  stableId: string
  mediaType: 'movie' | 'show'
  category: DiscoveryKind
  network?: string
  posterUrl?: string
  guids: string[]
  rank?: number
}

export type PopularEntry = {
  rank: number
  title: string
  year?: string
  mediaType: 'movie' | 'show'
  guids: string[]
}

export type DiscoverySnapshot = {
  updatedAt: string
  source: string
  trending: DiscoveryTitle[]
  comingSoon: DiscoveryTitle[]
  popularMovies: PopularEntry[]
  popularShows: PopularEntry[]
}

export type PopularMatch = {
  id: number
  rank: number
  matchedBy: 'guid' | 'title-year' | 'rating-fallback'
  score?: number
}

export function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function normalizeGuid(raw: string): string | undefined {
  const value = raw.trim().toLowerCase()
  if (!value) return undefined
  const direct = /^(imdb|tmdb|tvdb):\/\/([^/?#]+)/.exec(value)
  if (direct) return `${direct[1]}://${direct[2]}`
  // Legacy Plex agents:
  // com.plexapp.agents.imdb://tt0133093?lang=en
  // com.plexapp.agents.themoviedb://603?lang=en
  // com.plexapp.agents.thetvdb://81189?lang=en
  const legacyImdb = /imdb:\/\/(tt\d+)/.exec(value)
  if (legacyImdb) return `imdb://${legacyImdb[1]}`
  const legacyTmdb = /(?:themoviedb|tmdb):\/\/(\d+)/.exec(value)
  if (legacyTmdb) return `tmdb://${legacyTmdb[1]}`
  const legacyTvdb = /(?:thetvdb|tvdb):\/\/(\d+)/.exec(value)
  if (legacyTvdb) return `tvdb://${legacyTvdb[1]}`
  return undefined
}

// Bundled offline popularity ranks so the Most Popular tab works offline and
// in the portable single-file build even when /discovery.json is unreachable.
const bundledPopularMovies: PopularEntry[] = [
  {
    rank: 1,
    title: 'Dune: Part Two',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt15239678', 'tmdb://693134'],
  },
  {
    rank: 2,
    title: 'Oppenheimer',
    year: '2023',
    mediaType: 'movie',
    guids: ['imdb://tt15398776', 'tmdb://872585'],
  },
  {
    rank: 3,
    title: 'Sinners',
    year: '2025',
    mediaType: 'movie',
    guids: ['imdb://tt31193180', 'tmdb://1233413'],
  },
  {
    rank: 4,
    title: 'The Wild Robot',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt29623480', 'tmdb://1184918'],
  },
  {
    rank: 5,
    title: 'Anora',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt28607951', 'tmdb://1064213'],
  },
  {
    rank: 6,
    title: 'Conclave',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt20215234', 'tmdb://974576'],
  },
  {
    rank: 7,
    title: 'Furiosa: A Mad Max Saga',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt12037194', 'tmdb://786892'],
  },
  {
    rank: 8,
    title: 'The Substance',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt17526714', 'tmdb://933260'],
  },
  {
    rank: 9,
    title: 'Inside Out 2',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt22022452', 'tmdb://1022789'],
  },
  {
    rank: 10,
    title: 'Spider-Man: Across the Spider-Verse',
    year: '2023',
    mediaType: 'movie',
    guids: ['imdb://tt9362722', 'tmdb://569094'],
  },
  {
    rank: 11,
    title: 'Interstellar',
    year: '2014',
    mediaType: 'movie',
    guids: ['imdb://tt0816692', 'tmdb://157336'],
  },
  {
    rank: 12,
    title: 'The Dark Knight',
    year: '2008',
    mediaType: 'movie',
    guids: ['imdb://tt0468569', 'tmdb://155'],
  },
  {
    rank: 13,
    title: 'The Matrix',
    year: '1999',
    mediaType: 'movie',
    guids: ['imdb://tt0133093', 'tmdb://603'],
  },
  {
    rank: 14,
    title: 'Jurassic Park',
    year: '1993',
    mediaType: 'movie',
    guids: ['imdb://tt0107290', 'tmdb://329'],
  },
  {
    rank: 15,
    title: 'Pulp Fiction',
    year: '1994',
    mediaType: 'movie',
    guids: ['imdb://tt0110912', 'tmdb://680'],
  },
  {
    rank: 16,
    title: 'Parasite',
    year: '2019',
    mediaType: 'movie',
    guids: ['imdb://tt6751668', 'tmdb://496243'],
  },
  {
    rank: 17,
    title: 'Everything Everywhere All at Once',
    year: '2022',
    mediaType: 'movie',
    guids: ['imdb://tt6710474', 'tmdb://545611'],
  },
  {
    rank: 18,
    title: 'Nosferatu',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt5040012', 'tmdb://426063'],
  },
  {
    rank: 19,
    title: 'The Brutalist',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt8999762', 'tmdb://549509'],
  },
  {
    rank: 20,
    title: 'Alien: Romulus',
    year: '2024',
    mediaType: 'movie',
    guids: ['imdb://tt18412256', 'tmdb://945961'],
  },
  {
    rank: 21,
    title: 'Top Gun: Maverick',
    year: '2022',
    mediaType: 'movie',
    guids: ['imdb://tt1745960', 'tmdb://361743'],
  },
  {
    rank: 22,
    title: 'Inception',
    year: '2010',
    mediaType: 'movie',
    guids: ['imdb://tt1375666', 'tmdb://27205'],
  },
  {
    rank: 23,
    title: 'Blade Runner 2049',
    year: '2017',
    mediaType: 'movie',
    guids: ['imdb://tt1856101', 'tmdb://335984'],
  },
  {
    rank: 24,
    title: 'Mad Max: Fury Road',
    year: '2015',
    mediaType: 'movie',
    guids: ['imdb://tt1392190', 'tmdb://76341'],
  },
  {
    rank: 25,
    title: 'Poor Things',
    year: '2023',
    mediaType: 'movie',
    guids: ['imdb://tt14230458', 'tmdb://792307'],
  },
  {
    rank: 26,
    title: 'The Shawshank Redemption',
    year: '1994',
    mediaType: 'movie',
    guids: ['imdb://tt0111161', 'tmdb://278'],
  },
  {
    rank: 27,
    title: 'Back to the Future',
    year: '1985',
    mediaType: 'movie',
    guids: ['imdb://tt0088763', 'tmdb://105'],
  },
  {
    rank: 28,
    title: 'Terminator 2: Judgment Day',
    year: '1991',
    mediaType: 'movie',
    guids: ['imdb://tt0103064', 'tmdb://280'],
  },
  {
    rank: 29,
    title: 'Heat',
    year: '1995',
    mediaType: 'movie',
    guids: ['imdb://tt0113277', 'tmdb://949'],
  },
  {
    rank: 30,
    title: 'Toy Story',
    year: '1995',
    mediaType: 'movie',
    guids: ['imdb://tt0114709', 'tmdb://862'],
  },
]

const bundledPopularShows: PopularEntry[] = [
  {
    rank: 1,
    title: 'Severance',
    year: '2022',
    mediaType: 'show',
    guids: ['imdb://tt11280740', 'tmdb://95396', 'tvdb://371980'],
  },
  {
    rank: 2,
    title: 'The Last of Us',
    year: '2023',
    mediaType: 'show',
    guids: ['imdb://tt3581920', 'tmdb://100088', 'tvdb://392256'],
  },
  {
    rank: 3,
    title: 'Andor',
    year: '2022',
    mediaType: 'show',
    guids: ['imdb://tt9253284', 'tmdb://83867', 'tvdb://393189'],
  },
  {
    rank: 4,
    title: 'The Bear',
    year: '2022',
    mediaType: 'show',
    guids: ['imdb://tt14452776', 'tmdb://136315', 'tvdb://403294'],
  },
  {
    rank: 5,
    title: 'Shōgun',
    year: '2024',
    mediaType: 'show',
    guids: ['imdb://tt2788316', 'tmdb://126308', 'tvdb://392080'],
  },
  {
    rank: 6,
    title: 'Fallout',
    year: '2024',
    mediaType: 'show',
    guids: ['imdb://tt12637874', 'tmdb://106379', 'tvdb://384820'],
  },
  {
    rank: 7,
    title: 'The White Lotus',
    year: '2021',
    mediaType: 'show',
    guids: ['imdb://tt13406094', 'tmdb://111803', 'tvdb://390430'],
  },
  {
    rank: 8,
    title: 'Silo',
    year: '2023',
    mediaType: 'show',
    guids: ['imdb://tt14688458', 'tmdb://125988', 'tvdb://403245'],
  },
  {
    rank: 9,
    title: 'Slow Horses',
    year: '2022',
    mediaType: 'show',
    guids: ['imdb://tt5875444', 'tmdb://95480', 'tvdb://372462'],
  },
  {
    rank: 10,
    title: 'Arcane',
    year: '2021',
    mediaType: 'show',
    guids: ['imdb://tt11126994', 'tmdb://94605', 'tvdb://371028'],
  },
  {
    rank: 11,
    title: 'Breaking Bad',
    year: '2008',
    mediaType: 'show',
    guids: ['imdb://tt0903747', 'tmdb://1396', 'tvdb://81189'],
  },
  {
    rank: 12,
    title: 'Better Call Saul',
    year: '2015',
    mediaType: 'show',
    guids: ['imdb://tt3032476', 'tmdb://60059', 'tvdb://273181'],
  },
  {
    rank: 13,
    title: 'The Pitt',
    year: '2025',
    mediaType: 'show',
    guids: ['imdb://tt31938062', 'tmdb://250307', 'tvdb://448002'],
  },
  {
    rank: 14,
    title: 'The Studio',
    year: '2025',
    mediaType: 'show',
    guids: ['imdb://tt23649128', 'tmdb://247767', 'tvdb://439344'],
  },
  {
    rank: 15,
    title: 'Stranger Things',
    year: '2016',
    mediaType: 'show',
    guids: ['imdb://tt4574334', 'tmdb://66732', 'tvdb://305288'],
  },
  {
    rank: 16,
    title: 'The Penguin',
    year: '2024',
    mediaType: 'show',
    guids: ['imdb://tt15435876', 'tmdb://194764', 'tvdb://418020'],
  },
  {
    rank: 17,
    title: 'Succession',
    year: '2018',
    mediaType: 'show',
    guids: ['imdb://tt7660850', 'tmdb://76331', 'tvdb://338186'],
  },
  {
    rank: 18,
    title: 'Dark',
    year: '2017',
    mediaType: 'show',
    guids: ['imdb://tt5753856', 'tmdb://70523', 'tvdb://334824'],
  },
  {
    rank: 19,
    title: 'Twin Peaks',
    year: '1990',
    mediaType: 'show',
    guids: ['imdb://tt0098936', 'tmdb://1920', 'tvdb://70533'],
  },
  {
    rank: 20,
    title: 'The X-Files',
    year: '1993',
    mediaType: 'show',
    guids: ['imdb://tt0106179', 'tmdb://4087', 'tvdb://77398'],
  },
]

let liveSnapshot: DiscoverySnapshot | undefined

function safePosterUrl(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url) return undefined
  try {
    const parsed = new URL(url, location.href)
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return undefined
    const tmdb =
      parsed.origin === 'https://image.tmdb.org' &&
      /^\/t\/p\/w342\/[a-z0-9]+\.jpg$/i.test(parsed.pathname)
    const local =
      parsed.origin === location.origin &&
      /^\/posters\/[a-z0-9_-]+\.(?:jpg|png|webp)$/i.test(parsed.pathname)
    if (tmdb || local) return parsed.href
  } catch {
    return undefined
  }
  return undefined
}

function parseEntry(raw: unknown, fallbackRank: number): PopularEntry | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const row = raw as Record<string, unknown>
  if (typeof row.title !== 'string' || !row.title.trim()) return undefined
  const mediaType = row.mediaType === 'show' ? 'show' : 'movie'
  const guids = Array.isArray(row.guids)
    ? row.guids
        .map((g) => (typeof g === 'string' ? normalizeGuid(g) : undefined))
        .filter((g): g is string => !!g)
    : []
  const rank =
    typeof row.rank === 'number' && Number.isFinite(row.rank) && row.rank > 0
      ? Math.floor(row.rank)
      : fallbackRank
  return {
    rank,
    title: row.title.trim(),
    year: typeof row.year === 'string' || typeof row.year === 'number' ? String(row.year) : undefined,
    mediaType,
    guids,
  }
}

function parseTitle(raw: unknown, id: number, category: DiscoveryKind): DiscoveryTitle | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const row = raw as Record<string, unknown>
  if (typeof row.title !== 'string' || !row.title.trim()) return undefined
  if (typeof row.summary !== 'string' || !row.summary.trim()) return undefined
  const guids = Array.isArray(row.guids)
    ? row.guids
        .map((g) => (typeof g === 'string' ? normalizeGuid(g) : undefined))
        .filter((g): g is string => !!g)
    : []
  const title = row.title.trim()
  const year = typeof row.year === 'string' || typeof row.year === 'number' ? String(row.year) : ''
  const mediaType = row.mediaType === 'show' ? 'show' : 'movie'
  const stableId =
    typeof row.stableId === 'string' && row.stableId.trim()
      ? row.stableId.trim()
      : (guids[0] ?? `${category}:${mediaType}:${normalizeTitle(title)}:${year}`)
  return {
    id,
    stableId,
    mediaType,
    category,
    title,
    year,
    genre:
      typeof row.genre === 'string' && row.genre.trim()
        ? row.genre.trim()
        : mediaType === 'show'
          ? 'TV'
          : 'Movie',
    runtime: typeof row.runtime === 'string' ? row.runtime.trim() : '',
    rating: typeof row.rating === 'string' ? row.rating.trim() : '',
    summary: row.summary.trim(),
    network: typeof row.network === 'string' && row.network.trim() ? row.network.trim() : undefined,
    posterUrl: safePosterUrl(row.posterUrl),
    guids,
    rank: typeof row.rank === 'number' && Number.isFinite(row.rank) ? row.rank : undefined,
  }
}

export function parseDiscoverySnapshot(data: unknown): DiscoverySnapshot | undefined {
  if (!data || typeof data !== 'object') return undefined
  const obj = data as Record<string, unknown>
  const rawTrending = Array.isArray(obj.trending) ? obj.trending : []
  const rawComingSoon = Array.isArray(obj.comingSoon) ? obj.comingSoon : []
  const trending: DiscoveryTitle[] = []
  const comingSoon: DiscoveryTitle[] = []
  let nextId = 0
  for (const row of rawTrending) {
    const parsed = parseTitle(row, nextId, 'trending')
    if (parsed) {
      trending.push(parsed)
      nextId++
    }
  }
  for (const row of rawComingSoon) {
    const parsed = parseTitle(row, nextId, 'coming-soon')
    if (parsed) {
      comingSoon.push(parsed)
      nextId++
    }
  }
  const popularMovies = Array.isArray(obj.popularMovies)
    ? obj.popularMovies.map((row, idx) => parseEntry(row, idx + 1)).filter((e): e is PopularEntry => !!e)
    : []
  const popularShows = Array.isArray(obj.popularShows)
    ? obj.popularShows.map((row, idx) => parseEntry(row, idx + 1)).filter((e): e is PopularEntry => !!e)
    : []
  if (!trending.length && !comingSoon.length && !popularMovies.length && !popularShows.length)
    return undefined
  return {
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
    source: typeof obj.source === 'string' ? obj.source : 'Public discovery feed',
    trending,
    comingSoon,
    popularMovies,
    popularShows,
  }
}

export async function loadDiscoverySnapshot(
  signal: AbortSignal,
): Promise<DiscoverySnapshot | undefined> {
  if (signal.aborted) return undefined
  if (liveSnapshot) return liveSnapshot
  // Never attempt network fetches from portable offline file:// builds.
  if (
    typeof location === 'undefined' ||
    (location.protocol !== 'http:' && location.protocol !== 'https:')
  )
    return undefined
  try {
    const response = await fetch('./discovery.json', {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return undefined
    const parsed = parseDiscoverySnapshot(await response.json().catch(() => null))
    if (signal.aborted) return undefined
    if (parsed) liveSnapshot = parsed
    return parsed
  } catch {
    return undefined
  }
}

export function resetDiscoveryCache() {
  liveSnapshot = undefined
}

export function getPopularFeed(snapshot?: DiscoverySnapshot): {
  movies: PopularEntry[]
  shows: PopularEntry[]
  source: string
  live: boolean
} {
  const active = snapshot ?? liveSnapshot
  if (active && (active.popularMovies.length || active.popularShows.length)) {
    return {
      movies: active.popularMovies.length ? active.popularMovies : bundledPopularMovies,
      shows: active.popularShows.length ? active.popularShows : bundledPopularShows,
      source: active.source,
      live: true,
    }
  }
  return {
    movies: bundledPopularMovies,
    shows: bundledPopularShows,
    source: 'Bundled popularity snapshot',
    live: false,
  }
}

export function popularityLookup(snapshot?: DiscoverySnapshot) {
  const feed = getPopularFeed(snapshot)
  const guidRank = new Map<string, { rank: number; type: 'movie' | 'show' }>()
  const titleYearRank = new Map<string, { rank: number; type: 'movie' | 'show' }>()

  function index(entries: PopularEntry[], type: 'movie' | 'show') {
    for (const entry of entries) {
      for (const raw of entry.guids) {
        const g = normalizeGuid(raw)
        if (g && !guidRank.has(g)) guidRank.set(g, { rank: entry.rank, type })
      }
      const key = `${type}:${normalizeTitle(entry.title)}:${entry.year ?? ''}`
      if (!titleYearRank.has(key)) titleYearRank.set(key, { rank: entry.rank, type })
    }
  }
  index(feed.movies, 'movie')
  index(feed.shows, 'show')

  function lookup(item: PlexMovie): PopularMatch | undefined {
    let bestRank: number | undefined
    let matchedBy: PopularMatch['matchedBy'] | undefined

    if (item.guids?.length) {
      for (const g of item.guids) {
        const hit = guidRank.get(g)
        if (hit && hit.type === item.type) {
          if (bestRank === undefined || hit.rank < bestRank) {
            bestRank = hit.rank
            matchedBy = 'guid'
          }
        }
      }
    }
    if (bestRank === undefined) {
      const exactKey = `${item.type}:${normalizeTitle(item.title)}:${item.year}`
      const hit = titleYearRank.get(exactKey)
      if (hit) {
        bestRank = hit.rank
        matchedBy = 'title-year'
      }
    }
    if (bestRank !== undefined && matchedBy) {
      return { id: item.id, rank: bestRank, matchedBy, score: item.ratingScore }
    }
    return undefined
  }
  return { lookup, source: feed.source }
}

export function matchPopularInLibrary(
  items: PlexMovie[],
  order: number[],
  snapshot?: DiscoverySnapshot,
): {
  matches: PopularMatch[]
  guidMatches: number
  titleMatches: number
  fallbackUsed: boolean
  source: string
} {
  const { lookup, source } = popularityLookup(snapshot)
  const matched: PopularMatch[] = []
  let guidMatches = 0
  let titleMatches = 0
  const matchedIds = new Set<number>()

  for (const id of order) {
    const item = items[id]
    if (!item) continue
    const match = lookup(item)
    if (!match) continue
    matched.push({ ...match, id })
    matchedIds.add(id)
    if (match.matchedBy === 'guid') guidMatches++
    else titleMatches++
  }

  matched.sort((a, b) => a.rank - b.rank || (b.score ?? 0) - (a.score ?? 0))

  // Graceful fallback when a niche/test library has few or zero matches:
  // backfill using Plex's audienceRating / rating metadata already on the server.
  let fallbackUsed = false
  if (matched.length < 6) {
    const rated = order
      .filter((id) => !matchedIds.has(id) && (items[id]?.ratingScore ?? 0) > 0)
      .sort((a, b) => (items[b]?.ratingScore ?? 0) - (items[a]?.ratingScore ?? 0))
    if (rated.length) {
      fallbackUsed = true
      let nextRank = matched.length + 1
      for (const id of rated.slice(0, 48 - matched.length)) {
        matched.push({
          id,
          rank: nextRank++,
          matchedBy: 'rating-fallback',
          score: items[id]?.ratingScore,
        })
      }
    }
  }

  return { matches: matched, guidMatches, titleMatches, fallbackUsed, source }
}

export async function fetchDiscoveryPoster(url: string, signal: AbortSignal) {
  if (signal.aborted) return undefined
  const safe = safePosterUrl(url)
  if (!safe) return undefined
  try {
    const response = await fetch(safe, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      headers: { Accept: 'image/*' },
    })
    if (!response.ok) return undefined
    const blob = await response.blob()
    const mime = (blob.type.split(';')[0] ?? '').trim().toLowerCase()
    if (signal.aborted || !/^image\/(jpeg|png|webp)$/.test(mime)) return undefined
    return await createImageBitmap(blob)
  } catch {
    return undefined
  }
}
