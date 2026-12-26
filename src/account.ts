import { el } from './library'
import {
  beginLogin,
  takeLogin,
  completeLogin,
  serverRoutes,
  discover,
  connect,
  readLibrary,
  PlexError,
  type Server,
  type Connection,
  type Section,
} from './plex'
import { plexCollection, type Collection } from './collection'

export function setupAccount(enter: (collection: Collection) => void) {
  const panel = el<HTMLDialogElement>('#account')
  const status = el('#accountStatus')
  const options = el('#options')
  const link = el<HTMLAnchorElement>('#authorize')
  const signOut = el('#signOut')
  let token = '',
    operation = new AbortController()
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
    link.hidden = true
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
    }
  }
  function login() {
    void run('Sign in with Plex', 'Getting a private sign-in link…', async (signal) => {
      const pin = await beginLogin(signal)
      signal.throwIfAborted()
      link.href = pin.url
      link.hidden = false
      link.target = pin.finish ? '_blank' : '_self'
      if (!pin.finish) {
        status.textContent =
          'Plex will bring you back here after approval. Your session ends when you sign out or reload.'
        return
      }
      status.textContent =
        'Tab storage is unavailable. Approve Aisle 95 on Plex, then return to this tab.'
      const granted = await pin.finish()
      signal.throwIfAborted()
      token = granted
      servers()
    })
  }
  function servers() {
    void run('Choose a server', 'Finding your Plex servers…', async (signal) => {
      const available = await discover(token, signal)
      signal.throwIfAborted()
      status.textContent = available.length
        ? 'Select a server to see its libraries.'
        : 'No Plex servers found for this account. Check your shares or sign in with another account.'
      for (const s of available) action(s.name, () => select(s), s.owned ? 'Owned' : 'Shared')
      action('Refresh servers', servers)
    })
  }
  function select(server: Server, local = false) {
    void run(
      server.name,
      local ? 'Connecting over your local network…' : 'Checking remote connections…',
      async (signal) => {
        try {
          const connection = await connect(server, signal, local)
          signal.throwIfAborted()
          showSections(connection)
        } catch (err) {
          signal.throwIfAborted()
          const routes = serverRoutes(server)
          if (local || !routes.local.length || !(err instanceof PlexError)) throw err
          render(
            server.name,
            err.message +
              ' Your browser may ask for permission to use the local network. Aisle 95 only contacts this server and doesn’t scan for devices.',
          )
          action('Try local network', () => select(server, true))
          if (routes.remote.length || routes.relay.length)
            action('Retry remote connection', () => select(server))
          action('Back', servers)
        }
      },
      servers,
    )
  }
  function showSections(connection: Connection) {
    operation.abort()
    render(
      connection.server.name,
      connection.sections.length
        ? 'Choose a library to stock the store.'
        : 'No movie or TV libraries are available here.',
    )
    for (const s of connection.sections)
      action(s.title, () => load(connection, s), s.type === 'movie' ? 'Movies' : 'TV shows')
    action('Change server', servers)
  }
  function load(connection: Connection, section: Section) {
    const back = () => showSections(connection)
    void run(
      section.title,
      'Stocking the shelves…',
      async (signal) => {
        const items = await readLibrary(connection, section, signal, (n, total) => {
          if (!signal.aborted)
            status.textContent = 'Loaded ' + n + (total ? ' of ' + total : '') + ' titles…'
        })
        signal.throwIfAborted()
        if (!items.length) {
          status.textContent = 'This library is empty. Choose another library.'
          return
        }
        const key = connection.server.clientIdentifier + ':' + section.key
        if (!lists.has(key)) lists.set(key, new Set())
        const next = plexCollection(connection, section, items, lists.get(key)!)
        el('#plex span').textContent = connection.server.name
        el('#plex').title = 'Change Plex server or library'
        enter(next)
        panel.close()
      },
      back,
    )
  }
  const pending = takeLogin()
  if (pending !== undefined) {
    panel.showModal()
    void run(
      'Sign in with Plex',
      'Checking Plex approval…',
      async (signal) => {
        const granted = await completeLogin(pending, signal)
        signal.throwIfAborted()
        token = granted
        servers()
      },
      undefined,
      login,
    )
  }
  el('#plex').onclick = () => {
    panel.showModal()
    if (token) servers()
    else login()
  }
  el('#account .close').onclick = () => panel.close()
  panel.onclose = () => {
    operation.abort()
    options.replaceChildren()
    link.removeAttribute('href')
    if (token)
      el('#plex span').textContent =
        el('#plex span').textContent === 'Sign in with Plex' ? 'My Plex' : el('#plex span').textContent
  }
  signOut.onclick = () => {
    operation.abort()
    token = ''
    lists.clear()
    location.reload()
  }
}
