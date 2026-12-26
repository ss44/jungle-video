import { el } from './dom'
import { checkPlayer, players, sendPlayback, type Player } from './companion'
import { PlexError, type Connection, type Video } from './plex'

export function remoteControls() {
  const find = el<HTMLButtonElement>('#findPlayer')
  const device = el<HTMLSelectElement>('#player')
  const status = el('#remoteStatus')
  const start = el<HTMLButtonElement>('#playFromStart')
  const resume = el<HTMLButtonElement>('#resume')
  const controls = el('#playControls')
  let active: AbortController | undefined

  return (connection: Connection, signal: AbortSignal, video?: Video, position?: string) => {
    active?.abort()
    const run = new AbortController()
    active = run
    const lifetime = AbortSignal.any([signal, run.signal])
    const available = !!video && connection.server.playerIds.size > 0
    el('#remote').hidden = !video
    controls.hidden = device.hidden = true
    find.hidden = !available
    find.disabled = false
    find.textContent = 'Find a Plex player'
    device.replaceChildren()
    status.textContent = available ? '' : 'No linked players found. Use Plex Web to watch here.'
    if (!video || !available) return
    const selected = video
    let operation = new AbortController()

    function reset() {
      operation.abort()
      operation = new AbortController()
      controls.hidden = true
      return AbortSignal.any([lifetime, operation.signal])
    }
    const failed =
      'Check that the player is open and signed in, or use Plex Web. Server permissions and remote playback limits may apply.'
    async function confirm(player: Player) {
      const task = reset()
      status.textContent = 'Checking player…'
      try {
        await checkPlayer(connection, player, task)
        task.throwIfAborted()
        status.textContent =
          'Playing replaces the current queue and gives this device your server access for up to 48 hours. Only use a trusted player.'
        controls.hidden = false
        resume.hidden = !selected.offset
        resume.textContent = 'Resume at ' + position
        start.textContent = selected.offset ? 'Start over' : 'Play now'
        resume.onclick = () => void send(player, selected.offset)
        start.onclick = () => void send(player, 0)
      } catch {
        if (!task.aborted) status.textContent = 'Player unavailable. ' + failed
      }
    }
    async function send(player: Player, offset: number) {
      const task = reset()
      device.disabled = find.disabled = true
      status.textContent = 'Sending to ' + player.name + '…'
      try {
        await sendPlayback(connection, player, selected, offset, task)
        task.throwIfAborted()
        status.textContent = 'Playback request sent to ' + player.name + '.'
      } catch (error) {
        if (task.aborted) return
        const reason = error instanceof PlexError ? error.message : 'Check the player before retrying.'
        status.textContent = 'Couldn’t confirm playback. ' + reason + ' You can still open Plex Web.'
      } finally {
        if (!task.aborted) {
          device.disabled = find.disabled = false
          device.value = ''
        }
      }
    }
    find.onclick = async () => {
      const task = reset()
      find.disabled = true
      device.hidden = true
      status.textContent = 'Looking for connected players…'
      try {
        const choices = await players(connection, task)
        task.throwIfAborted()
        if (!choices.length) {
          status.textContent = 'No compatible players on this server. ' + failed
          return
        }
        device.replaceChildren(
          new Option('Choose a player', ''),
          ...choices.map((p) => new Option(p.name, p.id)),
        )
        device.hidden = device.disabled = false
        status.textContent = 'Select a device signed in to your Plex account.'
        device.onchange = () => {
          const player = choices.find((p) => p.id === device.value)
          if (player) void confirm(player)
          else {
            reset()
            status.textContent = 'Choose a player to check playback support.'
          }
        }
      } catch {
        if (!task.aborted) status.textContent = 'Player discovery unavailable. ' + failed
      } finally {
        if (!task.aborted) {
          find.disabled = false
          find.textContent = 'Refresh players'
        }
      }
    }
    lifetime.addEventListener(
      'abort',
      () => {
        operation.abort()
        find.onclick = device.onchange = resume.onclick = start.onclick = null
      },
      { once: true },
    )
  }
}
