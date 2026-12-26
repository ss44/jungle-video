import { el } from './dom'
import {
  beginLogin,
  takeLogin,
  completeLogin,
  serverRoutes,
  discover,
  connect,
  fetchSections,
  readLibrary,
  type PlexMovie,
  PlexError,
  type Server,
  type Connection,
} from './plex'
import { plexCollection } from './collection'
import {
  cacheCatalog,
  cachedCatalog,
  favorites,
  saveFavorites,
  forget,
  remember,
  remembered,
} from './remember'

export function setupAccount(
  enter: (collection: ReturnType<typeof plexCollection>) => void,
  update: (changed: Set<number>) => void,
) {
  const panel = el<HTMLDialogElement>('#account')
  const status = el('#accountStatus')
  const progress = el<HTMLProgressElement>('#accountProgress')
  const options = el('#options')
  const link = el<HTMLAnchorElement>('#authorize')
  const signOut = el('#signOut')
  const persist = el<HTMLInputElement>('#remember')
  const notice = el('#notice')
  const noticeText = el('#noticeText')
  const dismissNotice = el('#dismissNotice')
  const pendingChoice = 'aisle95:remember-login'
  let token = '',
    savedServer: string | undefined,
    keep = false,
    connected = false
  let operation = new AbortController()
  let importing: AbortController | undefined
  const locations = new Map<string, Map<string, number>>()
  const refresh = el<HTMLButtonElement>('#refresh')
  const stock = el('#stockStatus')
  function report(message: string, busy: boolean, incomplete = false) {
    refresh.disabled = busy
    el('#catalogStatus').textContent = stock.textContent = message
    stock.setAttribute('aria-busy', String(busy))
    stock.hidden = !busy && !incomplete
  }
  const lists = new Map<string, Set<string>>()
  function clearPendingChoice() {
    try {
      sessionStorage.removeItem(pendingChoice)
    } catch {}
  }
  function action(text: string, run: () => void, description?: string) {
    const button = document.createElement('button')
    const name = document.createElement('strong')
    name.textContent = text
    button.append(name)
    if (description) {
      const note = document.createElement('small')
      note.textContent = description
      button.append(note)
    }
    button.onclick = run
    options.append(button)
  }
  function render(title: string, message: string) {
    el('#account h1').textContent = title
    status.textContent = message
    options.replaceChildren()
    link.hidden = progress.hidden = el('#rememberChoice').hidden = true
    link.onclick = null
    progress.removeAttribute('value')
    link.removeAttribute('href')
    signOut.hidden = !token
  }
  async function run(
    title: string,
    message: string,
    task: (signal: AbortSignal) => Promise<void>,
    back?: () => void,
    retry: () => void = () => run(title, message, task, back),
  ) {
    operation.abort()
    operation = new AbortController()
    const { signal } = operation
    render(title, message)
    progress.hidden = false
    if (back) action('Back', back)
    try {
      await task(signal)
    } catch (err) {
      if (signal.aborted || operation.signal !== signal) return
      render(
        'Couldn’t connect',
        err instanceof PlexError
          ? err.message
          : 'Check your connection and try again. Your browser must allow requests to Plex.',
      )
      action('Try again', retry)
      if (back) action('Back', back)
    } finally {
      if (operation.signal === signal && !signal.aborted) progress.hidden = true
    }
  }
  function approved(granted: string, save: boolean) {
    forget()
    clearPendingChoice()
    token = granted
    keep = save && remember({ token })
    if (save && !keep) warn('Browser storage is unavailable. This sign-in will last for this tab only.')
    servers(true)
  }
  function warn(message: string) {
    noticeText.textContent = message
    notice.hidden = false
  }
  function login() {
    void run('Sign in with Plex', 'Getting a private sign-in link…', async (signal) => {
      const pin = await beginLogin(signal)
      signal.throwIfAborted()
      signal.addEventListener('abort', clearPendingChoice, { once: true })
      link.href = pin.url
      link.hidden = el('#rememberChoice').hidden = false
      link.target = pin.finish ? '_blank' : '_self'
      link.onclick = () => {
        try {
          sessionStorage.setItem(pendingChoice, String(persist.checked))
        } catch {}
      }
      if (!pin.finish) {
        status.textContent = 'Plex will bring you back here after approval.'
        return
      }
      status.textContent =
        'Tab storage is unavailable. Approve Aisle 95 on Plex, then return to this tab.'
      const granted = await pin.finish()
      signal.throwIfAborted()
      approved(granted, persist.checked)
    })
  }
  function servers(automatic = false) {
    void run('Choose a server', 'Finding your Plex servers…', async (signal) => {
      const available = await discover(token, signal)
      signal.throwIfAborted()
      const previous = available.find((s) => s.clientIdentifier === savedServer)
      if (automatic && (previous || available.length === 1)) {
        const chosen = previous ?? available[0]
        if (chosen) {
          select(chosen, false, !!previous)
          return
        }
      }
      status.textContent = available.length
        ? 'Select a server to load all movie and TV libraries.'
        : 'No Plex servers found for this account. Check your shares or sign in with another account.'
      for (const s of available) action(s.name, () => select(s), s.owned ? 'Owned' : 'Shared')
      action('Refresh servers', () => servers())
    })
  }
  function select(server: Server, local = false, restore = false) {
    void run(
      server.name,
      local ? 'Connecting over your local network…' : 'Checking remote connections…',
      async (signal) => {
        let connection: Connection
        try {
          connection = await connect(server, signal, local)
        } catch (err) {
          signal.throwIfAborted()
          const routes = serverRoutes(server)
          if (local || !routes.local.length || !(err instanceof PlexError)) throw err
          render(
            server.name,
            err.message +
              ' Your browser may ask for permission to use the local network. Aisle 95 only contacts this server and doesn’t scan for devices.',
          )
          action('Try local network', () => select(server, true, restore))
          if (routes.remote.length || routes.relay.length)
            action('Retry remote connection', () => select(server, false, restore))
          action('Back', () => servers())
          return
        }
        signal.throwIfAborted()
        await load(connection, signal, restore)
      },
      () => servers(),
    )
  }
  async function load(connection: Connection, signal: AbortSignal, restore: boolean) {
    const { server } = connection
    if (!connection.sections.length)
      throw new PlexError('No movie or TV libraries are available on this server.')
    const key = server.clientIdentifier
    if (!lists.has(key)) lists.set(key, keep ? favorites(key) : new Set())
    if (!locations.has(key)) locations.set(key, new Map())
    const next = plexCollection(connection, locations.get(key)!, lists.get(key)!, keep)
    let entered = false
    function apply(items: PlexMovie[]) {
      const changed = next.floor.stock(items)
      if (!entered) {
        // Only cancel a previous server's background import once the new server has titles ready.
        importing?.abort()
        // Keep the scan alive when the first batch closes the sign-in dialog.
        importing = operation
        operation = new AbortController()
        entered = true
        connected = true
        if (keep && !remember({ token, server: key })) {
          next.remember = keep = false
          warn('Your browser couldn’t save this session. You can still browse this tab.')
        }
        el('#plex span').textContent = server.name || 'My Plex'
        el('#plex').title = 'Refresh libraries or change Plex server'
        refresh.onclick = () => {
          importing?.abort()
          importing = new AbortController()
          notice.hidden = true
          void scan(importing.signal, undefined, true)
        }
        panel.close()
        enter(next)
      } else if (changed.size) {
        next.invalidate(changed)
        update(changed)
      }
    }

    async function scan(active: AbortSignal, cached?: PlexMovie[], refreshSections = false) {
      const seen = new Set<string>()
      const failed: string[] = []
      let authFailure: PlexError | undefined
      function batch(items: PlexMovie[]) {
        for (const item of items) seen.add(item.key)
        apply(items)
      }
      try {
        if (cached) batch(cached)
        else {
          if (refreshSections) {
            report('Checking libraries…', true)
            connection.sections = await fetchSections(
              server,
              connection.origin,
              connection.local,
              active,
            )
            active.throwIfAborted()
          }
          const sections = connection.sections
          for (const [index, section] of sections.entries()) {
            active.throwIfAborted()
            let count = 0
            function loading(total?: number) {
              const message =
                'Library ' +
                (index + 1) +
                ' of ' +
                sections.length +
                ' · ' +
                section.title +
                ' — ' +
                count.toLocaleString() +
                (total ? ' of ' + total.toLocaleString() : '') +
                ' titles'
              if (entered) report(message, true)
              else status.textContent = message
            }
            loading()
            try {
              for await (const { items, total } of readLibrary(connection, section, active)) {
                active.throwIfAborted()
                count += items.length
                batch(items)
                loading(total)
              }
            } catch (error) {
              active.throwIfAborted()
              if (error instanceof PlexError && (error.status === 401 || error.status === 403))
                authFailure ??= error
              if (!entered && sections.length === 1) throw error
              failed.push(section.title)
            }
          }
        }
        active.throwIfAborted()
        if (!entered) {
          if (authFailure && failed.length === connection.sections.length) throw authFailure
          throw new PlexError(
            failed.length
              ? 'Couldn’t load the libraries. Check your access in Plex Web and retry.'
              : 'All movie and TV libraries are empty.',
          )
        }
        if (failed.length) {
          report('Import incomplete. Open search to refresh.', false, true)
          warn('Couldn’t load ' + failed.join(', ') + '. Open search to retry.')
          return
        }
        // A partial scan cannot establish that a title or favorite was removed.
        const removed = next.floor.finish(seen)
        for (const saved of next.saved) if (!seen.has(saved)) next.saved.delete(saved)
        next.invalidate(removed)
        update(removed)
        if (keep) {
          saveFavorites(key, next.saved)
          if (
            !cached &&
            !cacheCatalog(
              connection,
              next.order.map((id) => next.items[id]).filter((item): item is PlexMovie => !!item),
            )
          )
            warn('Your catalog is too large to save. It will reload from Plex next time.')
        }
        report(seen.size + (seen.size === 1 ? ' title' : ' titles'), false)
      } catch (error) {
        if (active.aborted) return
        if (!entered) throw error
        report('Import incomplete. Open search to refresh.', false, true)
        if (error instanceof PlexError && (error.status === 401 || error.status === 403))
          warn(error.message)
      } finally {
        if (importing?.signal === active) importing = undefined
      }
    }
    el('#account h1').textContent = 'Stocking the shelves'
    await scan(signal, restore && keep ? cachedCatalog(connection) : undefined)
  }
  const pending = takeLogin()
  const saved = remembered()
  if (pending !== undefined) {
    panel.showModal()
    let save = false
    try {
      save = sessionStorage.getItem(pendingChoice) === 'true'
      sessionStorage.removeItem(pendingChoice)
    } catch {}
    void run(
      'Sign in with Plex',
      'Checking Plex approval…',
      async (signal) => {
        const granted = await completeLogin(pending, signal)
        signal.throwIfAborted()
        approved(granted, save)
      },
      undefined,
      login,
    )
  } else if (saved) {
    token = saved.token
    keep = true
    savedServer = saved.server
    panel.showModal()
    servers(true)
  }
  el('#plex').onclick = () => {
    panel.showModal()
    notice.hidden = true
    if (token) servers()
    else login()
  }
  dismissNotice.onclick = () => {
    notice.hidden = true
  }
  el('#account .close').onclick = () => panel.close()
  panel.onclose = () => {
    operation.abort()
    options.replaceChildren()
    link.onclick = null
    link.removeAttribute('href')
    if (token && !connected) el('#plex span').textContent = 'My Plex'
  }
  signOut.onclick = () => {
    operation.abort()
    importing?.abort()
    clearPendingChoice()
    token = ''
    forget()
    location.reload()
  }
}
