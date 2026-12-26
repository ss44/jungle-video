// Requests go through the verified PMS origin. A device-provided host is never
// used for an authenticated fetch, including when playing to a remote client.
import { request, PlexError, type Connection, type Video } from './plex'

export type Player = { id: string; name: string }
type Device = {
  name?: string
  title?: string
  product?: string
  machineIdentifier: string
  protocol?: string
  protocolCapabilities?: string
}
type Container = { Server?: Device[]; Player?: Device[]; playQueueID?: number; token?: string }
let commandId = 0

async function container(response: Response): Promise<Container> {
  const body = (await response.text()).trimStart()
  if (body.startsWith('<')) {
    const doc = new DOMParser().parseFromString(body, 'application/xml')
    const root = doc.documentElement
    if (!doc.querySelector('parsererror') && root.tagName === 'MediaContainer')
      return {
        Server: Array.from(
          root.querySelectorAll('Server,Player'),
          (el) => Object.fromEntries(Array.from(el.attributes, (a) => [a.name, a.value])) as Device,
        ),
        playQueueID: Number(root.getAttribute('playQueueID')),
        token: root.getAttribute('token') ?? undefined,
      }
  } else {
    let result: unknown
    try {
      result = JSON.parse(body)
    } catch {
      result = null
    }
    const mc =
      result && typeof result === 'object'
        ? (result as { MediaContainer?: Container }).MediaContainer
        : null
    if (mc && typeof mc === 'object') return mc
  }
  throw new PlexError('Unexpected player response. Open this title in Plex Web instead.')
}

async function relay(
  c: Connection,
  player: Player,
  command: string,
  params: URLSearchParams,
  signal: AbortSignal,
) {
  params.set('commandID', String(++commandId))
  const response = await request(
    c.origin + '/player/' + command + '?' + params,
    signal,
    c.server.accessToken,
    { local: c.local, timeout: 8000, target: player.id },
  )
  const responder = response.headers.get('X-Plex-Client-Identifier')
  if (responder && responder !== player.id)
    throw new PlexError('Plex returned a different player. Please reconnect.')
  return response
}

export async function players(c: Connection, signal: AbortSignal): Promise<Player[]> {
  const data = await container(
    await request(c.origin + '/clients', signal, c.server.accessToken, { local: c.local }),
  )
  const found = new Map<string, Player>()
  for (const d of [...(data.Server ?? []), ...(data.Player ?? [])]) {
    const caps = new Set(d.protocolCapabilities?.toLowerCase().split(/\s*,\s*/))
    const id = d.machineIdentifier
    if (!id || !c.server.playerIds.has(id) || (d.protocol && d.protocol !== 'plex')) continue
    if (!caps.has('timeline') || !caps.has('playback') || !caps.has('playqueues')) continue
    found.set(id, { id, name: d.name || d.title || d.product || 'Plex player' })
  }
  return [...found.values()]
}

export async function checkPlayer(c: Connection, player: Player, signal: AbortSignal) {
  const response = await relay(c, player, 'timeline/poll', new URLSearchParams({ wait: '0' }), signal)
  await container(response)
}

export async function sendPlayback(
  c: Connection,
  player: Player,
  video: Video,
  offset: number,
  signal: AbortSignal,
) {
  if (!c.server.playerIds.has(player.id)) throw new PlexError('This device is no longer available.')
  await checkPlayer(c, player, signal)
  const { origin, server } = c
  const key = '/library/metadata/' + video.key
  const query = new URLSearchParams({
    type: 'video',
    uri: 'server://' + server.clientIdentifier + '/com.plexapp.plugins.library' + key,
    key,
    continuous: '0',
    shuffle: '0',
  })
  const queue = await container(
    await request(origin + '/playQueues?' + query, signal, server.accessToken, {
      method: 'POST',
      local: c.local,
    }),
  )
  if (!/^\d+$/.test(String(queue.playQueueID)) || !Number(queue.playQueueID))
    throw new PlexError('Plex could not create a play queue.')
  // Plex Companion requires a temporary delegation in its playMedia command.
  // Never substitute a persistent account or server token, even on error.
  const grant = await container(
    await request(origin + '/security/token?type=delegation&scope=all', signal, server.accessToken, {
      method: 'POST',
      local: c.local,
    }),
  )
  if (!grant.token?.startsWith('transient-') || grant.token === server.accessToken)
    throw new PlexError('The server could not authorize this player.')
  const address = new URL(origin)
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0))
  const params = new URLSearchParams({
    key,
    machineIdentifier: server.clientIdentifier,
    type: 'video',
    protocol: 'https',
    address: address.hostname.replace(/^\[|\]$/g, ''),
    port: address.port || '443',
    offset: String(safeOffset),
    containerKey: '/playQueues/' + queue.playQueueID + '?window=200&own=1',
    token: grant.token,
  })
  const response = await relay(c, player, 'playback/playMedia', params, signal)
  const body = (await response.text()).trim()
  if (!body || body === 'OK') return
  let code: unknown
  if (body.startsWith('<')) {
    const doc = new DOMParser().parseFromString(body, 'application/xml')
    if (!doc.querySelector('parsererror')) code = doc.documentElement.getAttribute('code')
  } else {
    try {
      const parsed = JSON.parse(body)
      code = parsed && typeof parsed === 'object' ? (parsed as { code?: unknown }).code : undefined
    } catch {
      code = undefined
    }
  }
  if (Number(code) !== 200)
    throw new PlexError('The player did not confirm this request. Check the device before retrying.')
}
