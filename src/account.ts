import { el } from './dom'
import {
  beginLogin,
  takeLogin,
  completeLogin,
  serverRoutes,
  discover,
  connect,
  readLibraries,
  PlexError,
  type Server,
  type Connection,
} from './plex'
import { plexCollection, type Collection } from './collection'
import { cacheCatalog, cachedCatalog, favorites, forget, remember, remembered } from './remember'

export function setupAccount(enter: (collection: Collection) => void) {
  const panel = el<HTMLDialogElement>('#account')
  const status = el('#accountStatus')
  const progress = el<HTMLProgressElement>('#accountProgress')
  const options = el('#options')
  const link = el<HTMLAnchorElement>('#authorize')
  const signOut = el('#signOut')
  const persist = el<HTMLInputElement>('#remember')
  const notice = el('#notice')
  const pendingChoice = 'aisle95:remember-login'
  let token = '',
    savedServer: string | undefined,
    keep = false
  let operation = new AbortController()
  const lists = new Map<string, Set<string>>()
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
      if (signal.aborted) return
      render(
        'Couldn’t connect',
        err instanceof PlexError
          ? err.message
          : 'Check your connection and try again. Your browser must allow requests to Plex.',
      )
      action('Try again', retry)
      if (back) action('Back', back)
    } finally {
      if (!signal.aborted) progress.hidden = true
    }
  }
  function approved(granted: string, save: boolean) {
    forget()
    token = granted
    keep = save && remember({ token })
    if (save && !keep) warn('Browser storage is unavailable. This sign-in will last for this tab only.')
    servers(true)
  }
  function warn(message: string) {
    notice.textContent = message
    notice.hidden = false
  }
  function login() {
    void run('Sign in with Plex', 'Getting a private sign-in link…', async (signal) => {
      const pin = await beginLogin(signal)
      signal.throwIfAborted()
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
        select(previous ?? available[0], false, !!previous)
        return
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
    const { server, sections } = connection
    const key = server.clientIdentifier
    el('#account h1').textContent = 'Stocking the shelves'
    status.textContent = 'Opening your catalog…'
    const cached = restore && keep ? cachedCatalog(connection) : undefined
    const { items, failed } = cached
      ? { items: cached, failed: [] }
      : await readLibraries(connection, signal, (section, index, count, total) => {
          if (signal.aborted) return
          status.textContent =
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
          progress.max = sections.length
          progress.value = index + (total ? Math.min(1, count / total) : 0)
        })
    signal.throwIfAborted()
    progress.max = 1
    progress.value = 1
    status.textContent = 'Shelving ' + items.length.toLocaleString() + ' titles…'
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    signal.throwIfAborted()
    savedServer = key
    if (!lists.has(key)) lists.set(key, keep ? favorites(key) : new Set())
    if (keep && !remember({ token, server: key })) {
      keep = false
      warn('Your browser couldn’t save this session. You can still browse this tab.')
    }
    if (failed.length) warn('Couldn’t load ' + failed.join(', ') + '. Choose the server again to retry.')
    else if (!cached && keep && !cacheCatalog(connection, items))
      warn('Your catalog is too large to save. It will reload from Plex next time.')
    el('#plex span').textContent = server.name
    el('#plex').title = 'Refresh libraries or change Plex server'
    enter(plexCollection(connection, items, lists.get(key)!, keep))
    panel.close()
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
  notice.onclick = () => {
    notice.hidden = true
  }
  el('#account .close').onclick = () => panel.close()
  panel.onclose = () => {
    operation.abort()
    options.replaceChildren()
    link.removeAttribute('href')
    if (token && el('#plex span').textContent === 'Sign in with Plex')
      el('#plex span').textContent = 'My Plex'
  }
  signOut.onclick = () => {
    operation.abort()
    token = ''
    forget()
    location.reload()
  }
}
