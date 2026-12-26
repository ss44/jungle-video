import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Refreshes public/discovery.json from open public movie popularity feeds
// without requiring any client-side API secrets. Falls back to preserving
// existing entries if an upstream feed is unreachable.
const target = resolve('public/discovery.json')
const existing = JSON.parse(readFileSync(target, 'utf8'))

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'JungleVideo-Discovery-Refresh/1.0' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.json()
}

async function main() {
  const next = { ...existing, updatedAt: new Date().toISOString() }
  try {
    // Public StevenLu popular movies list (CC0 / open community JSON).
    const rows = await fetchJson('https://popular-movies-data.stevenlu.com/movies.json')
    if (Array.isArray(rows) && rows.length) {
      const seen = new Set()
      const merged = []
      for (const row of rows) {
        if (!row?.title || !row?.imdb_id) continue
        const imdb = 'imdb://' + String(row.imdb_id).trim()
        if (seen.has(imdb)) continue
        seen.add(imdb)
        merged.push({
          rank: merged.length + 1,
          title: String(row.title).trim(),
          year: row.release_date ? String(row.release_date).slice(0, 4) : undefined,
          mediaType: 'movie',
          guids: [imdb],
        })
        if (merged.length >= 250) break
      }
      if (merged.length >= 20) {
        next.popularMovies = merged
        next.source = 'Public Popularity Aggregate (StevenLu + Curated TV)'
      }
    }
  } catch (err) {
    console.warn('Could not fetch upstream popular movies feed; keeping existing snapshot:', err.message)
  }
  writeFileSync(target, JSON.stringify(next, null, 2) + '\n', 'utf8')
  console.log(
    `Updated ${target}: ${next.trending.length} trending, ${next.comingSoon.length} coming soon, ${next.popularMovies.length} popular movies, ${next.popularShows.length} popular shows`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
