import { remoteControls } from './remote'
import { el } from './dom'
import { episodes, suggestedEpisode, type Episode, type Video, type PlexMovie } from './plex'
import type { Collection } from './collection'

export function timestamp(ms: number) {
  const seconds = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0
  const two = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return (hours ? hours + ':' + two(minutes) : minutes) + ':' + two(seconds % 60)
}

function playbackProgress(video?: Video) {
  const panel = el('#progress')
  panel.hidden = !video || !(video.watched || video.offset)
  if (panel.hidden || !video) return
  const bar = el<HTMLProgressElement>('#progress progress')
  bar.hidden = !!video.offset && !video.duration
  bar.value = video.offset && video.duration ? (100 * video.offset) / video.duration : 100
  el('#progress span').textContent = video.offset
    ? timestamp(video.offset) + (video.duration ? ' of ' + timestamp(video.duration) : ' watched')
    : 'Watched'
}

// These mobile routes point at the movie or show. Exact episodes use Plex Web.
function nativeLink(server: string, item: PlexMovie) {
  const app = el<HTMLAnchorElement>('#native')
  const mobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  app.hidden = !mobile
  app.removeAttribute('href')
  if (!mobile) return
  const tv = item.type === 'show'
  app.textContent = tv ? 'Try series in Plex app' : 'Try movie in Plex app'
  app.href =
    'plex://libraries/' +
    encodeURIComponent(server) +
    '/unmatched/' +
    (tv ? 'tv/' : '') +
    encodeURIComponent('/library/metadata/' + item.key)
}

export function setupViewing() {
  const remote = remoteControls()
  const remembered = new WeakMap<Collection, Map<string, string>>()
  const watch = el<HTMLAnchorElement>('#watch')
  const season = el<HTMLSelectElement>('#season')
  const episode = el<HTMLSelectElement>('#episode')
  const series = el('#series')
  const state = el('#episodeState')
  const retry = el<HTMLButtonElement>('#retryEpisodes')
  const next = el<HTMLButtonElement>('#upNext')
  function show(collection: Collection, id: number, signal: AbortSignal) {
    const panel = el('#viewing')
    panel.hidden = !collection.connection
    if (!collection.connection) return
    const { connection } = collection
    const item = collection.items[id]
    if (!item) return
    const targetItem = item
    const tv = targetItem.type === 'show'
    nativeLink(connection.server.clientIdentifier, targetItem)
    watch.href = targetItem.url
    watch.textContent = tv ? 'Open series in Plex Web' : 'Open in Plex Web'
    series.hidden = retry.hidden = state.hidden = true
    playbackProgress(tv ? undefined : targetItem)
    remote(connection, signal, tv ? undefined : targetItem, timestamp(targetItem.offset))
    if (!tv) return
    if (!remembered.has(collection)) remembered.set(collection, new Map())
    const history = remembered.get(collection)!
    async function load() {
      retry.hidden = true
      state.hidden = false
      state.textContent = 'Loading episodes…'
      let entries: Episode[]
      try {
        entries = await episodes(connection, targetItem.key, signal)
      } catch {
        if (signal.aborted) return
        state.textContent = 'Episodes unavailable. Check your connection or open the series in Plex Web.'
        retry.hidden = false
        return
      }
      if (signal.aborted) return
      if (!entries.length) {
        state.textContent = 'No episodes are available for this account.'
        retry.hidden = false
        return
      }
      series.hidden = false
      state.hidden = true
      const seasons = [...new Set(entries.map((e) => e.season))]
      const rec = suggestedEpisode(entries)
      if (!rec) return
      const recommended = rec
      const watched = entries.filter((e) => e.watched).length
      el('#seriesProgress').textContent = watched + ' / ' + entries.length + ' watched'
      season.replaceChildren(
        ...seasons.map((n) => new Option(n === 0 ? 'Specials' : 'Season ' + n, String(n))),
      )
      function select(e: Episode) {
        history.set(targetItem.key, e.key)
        episode.value = e.key
        watch.href = e.url
        watch.textContent = 'Open episode in Plex Web'
        el('#episodeDetails strong').textContent =
          'E' +
          e.number +
          ' · ' +
          e.title +
          (e.duration ? ' · ' + Math.round(e.duration / 60000) + ' min' : '')
        el('#episodeDetails p').textContent = e.summary
        playbackProgress(e)
        remote(connection, signal, e, timestamp(e.offset))
        next.hidden = recommended.watched && !recommended.offset
        next.textContent = recommended.offset ? 'Continue watching' : 'Next unwatched'
        next.disabled = e.key === recommended.key
      }
      function choose(e: Episode) {
        season.value = String(e.season)
        const list = entries.filter((row) => row.season === e.season)
        episode.replaceChildren(
          ...list.map(
            (row) =>
              new Option(
                (row.offset ? '◐ ' : row.watched ? '✓ ' : '') + row.number + '. ' + row.title,
                row.key,
              ),
          ),
        )
        select(e)
      }
      season.onchange = () => {
        const match = entries.find((e) => e.season === Number(season.value))
        if (match) choose(match)
      }
      episode.onchange = () => {
        const match = entries.find((e) => e.key === episode.value)
        if (match) select(match)
      }
      next.onclick = () => choose(recommended)
      choose(entries.find((e) => e.key === history.get(targetItem.key)) ?? recommended)
    }
    retry.onclick = load
    void load()
    signal.addEventListener(
      'abort',
      () => {
        season.onchange = episode.onchange = retry.onclick = next.onclick = null
        season.replaceChildren()
        episode.replaceChildren()
      },
      { once: true },
    )
  }
  return { show }
}
