import { el } from './dom'
import { recordDiagnostic, recordImportTiming } from './diagnostics'
import {
  beginLogin,
  takeLogin,
  completeLogin,
  serverRoutes,
  discover,
  connect,
  fetchSections,
  fetchUser,
  fetchHomeUsers,
  switchHomeUser,
  readLibrary,
  type AccountUser,
  type HomeUser,
  type PlexMovie,
  PlexError,
  type Server,
  type Connection,
} from './plex'
import { plexCollection } from './collection'
import {
  DEFAULT_SESSION_TTL_MS,
  SHORT_SESSION_TTL_MS,
  cacheCatalog,
  cachedCatalog,
  favorites,
  saveFavorites,
  clearFavorites,
  loadServerPrefs,
  saveServerPrefs,
  forget,
  forgetCatalogCache,
  remember,
  remembered,
  wasSessionExpired,
} from './remember'

export function setupAccount(
  enter: (collection: ReturnType<typeof plexCollection>) => void,
  update: (changed: Set<number>) => void,
  onBrandingChange?: (sign?: string) => void,
) {
  const panel = el<HTMLDialogElement>('#account')
  const status = el('#accountStatus')
  const progress = el<HTMLProgressElement>('#accountProgress')
  const options = el('#options')
  const link = el<HTMLAnchorElement>('#authorize')
  const signOut = el('#signOut')
  const persist = el<HTMLInputElement>('#remember')
  const durationSelect = el<HTMLSelectElement>('#sessionDuration')
  const pinForm = el<HTMLFormElement>('#pinForm')
  const pinInput = el<HTMLInputElement>('#pinInput')
  const pinCancel = el<HTMLButtonElement>('#pinCancel')
  const serverSettings = el('#serverSettings')
  const customSignInput = el<HTMLInputElement>('#customSign')
  const saveBrandingBtn = el<HTMLButtonElement>('#saveBranding')
  const libraryToggles = el('#libraryToggles')
  const optInSaveList = el<HTMLInputElement>('#optInSaveList')
  const clearSavedDataBtn = el<HTMLButtonElement>('#clearSavedData')
  const manageDevicesLink = el<HTMLAnchorElement>('#manageDevices')
  const notice = el('#notice')
  const noticeText = el('#noticeText')
  const dismissNotice = el('#dismissNotice')
  const pendingChoice = 'aisle95:remember-login'
  const pendingDuration = 'aisle95:remember-duration'

  let token = '',
    savedServer: string | undefined,
    keep = false,
    sessionTtlMs = DEFAULT_SESSION_TTL_MS,
    connected = false
  let activeUser: AccountUser | undefined
  let activeConnection: Connection | undefined
  let activeCollection: ReturnType<typeof plexCollection> | undefined
  let operation = new AbortController()
  let importing: AbortController | undefined
  const locations = new Map<string, Map<string, number>>()
  const lists = new Map<string, Set<string>>()
  const memoryPrefs = new Map<
    string,
    { sign?: string; disabledSections?: string[]; saveList?: boolean }
  >()
  const refresh = el<HTMLButtonElement>('#refresh')
  const stock = el('#stockStatus')

  function scopeKey(serverId: string) {
    return `${activeUser?.uuid ?? ''}:${serverId}`
  }

  function report(message: string, busy: boolean, incomplete = false) {
    refresh.disabled = busy
    el('#catalogStatus').textContent = stock.textContent = message
    stock.setAttribute('aria-busy', String(busy))
    stock.hidden = !busy && !incomplete
  }

  function clearPendingChoice() {
    try {
      sessionStorage.removeItem(pendingChoice)
      sessionStorage.removeItem(pendingDuration)
    } catch {}
  }

  function resetPinForm() {
    pinInput.value = ''
    pinForm.hidden = true
    pinForm.onsubmit = null
    pinCancel.onclick = null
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
    resetPinForm()
    serverSettings.hidden = true
    link.hidden = progress.hidden = el('#rememberChoice').hidden = true
    link.onclick = null
    progress.removeAttribute('value')
    link.removeAttribute('href')
    signOut.hidden = !token
    manageDevicesLink.hidden = !token
    clearSavedDataBtn.hidden = !token && !hasStoredPlexData()
  }

  function hasStoredPlexData() {
    try {
      return Object.keys(localStorage).some((k) => k.startsWith('aisle95:plex:'))
    } catch {
      return false
    }
  }

  function warn(message: string) {
    noticeText.textContent = message
    notice.hidden = false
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
      // Detect revoked or expired remembered token and offer clean recovery.
      if (err instanceof PlexError && (err.status === 401 || err.status === 403) && keep && !connected) {
        recordDiagnostic('auth_revoked', err.status)
        forget()
        token = ''
        keep = false
        activeUser = undefined
        render(
          'Session expired or revoked',
          'Your remembered Plex sign-in is no longer valid. Saved browser data was cleared. Sign in again to reconnect.',
        )
        action('Sign in with Plex', login)
        return
      }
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

  function approved(granted: string, save: boolean, ttlMs = DEFAULT_SESSION_TTL_MS) {
    forget()
    clearPendingChoice()
    token = granted
    sessionTtlMs = ttlMs
    keep = save && remember({ token }, ttlMs)
    if (save && !keep) warn('Browser storage is unavailable. This sign-in will last for this tab only.')
    servers(true)
  }

  function login() {
    void run('Sign in with Plex', 'Getting a private sign-in link…', async (signal) => {
      const pin = await beginLogin(signal)
      signal.throwIfAborted()
      signal.addEventListener('abort', clearPendingChoice, { once: true })
      link.href = pin.url
      link.hidden = el('#rememberChoice').hidden = false
      link.target = pin.finish ? '_blank' : '_self'
      const chosenTtl = () =>
        durationSelect.value === '24h' ? SHORT_SESSION_TTL_MS : DEFAULT_SESSION_TTL_MS
      link.onclick = () => {
        try {
          sessionStorage.setItem(pendingChoice, String(persist.checked))
          sessionStorage.setItem(pendingDuration, durationSelect.value)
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
      approved(granted, persist.checked, chosenTtl())
    })
  }

  function updatePlexButtonLabel(serverName: string) {
    const label = activeUser?.restricted
      ? `${serverName || 'My Plex'} (${activeUser.title})`
      : serverName || 'My Plex'
    el('#plex span').textContent = label
    el('#plex').title = 'Refresh libraries, settings, or switch Plex server/profile'
  }

  function showServerSettings() {
    if (!activeConnection || !activeCollection) {
      serverSettings.hidden = true
      return
    }
    const conn = activeConnection
    const coll = activeCollection
    const serverId = conn.server.clientIdentifier
    const accountId = activeUser?.uuid
    const stored =
      (keep ? loadServerPrefs(serverId, accountId) : undefined) ??
      memoryPrefs.get(scopeKey(serverId)) ??
      {}
    customSignInput.value = stored.sign ?? coll.branding?.sign ?? ''
    customSignInput.placeholder = conn.server.name || 'Be Kind, Rewind'
    optInSaveList.checked = coll.saveList ?? keep

    libraryToggles.replaceChildren()
    const disabled = coll.branding?.disabledSections ?? new Set<string>()
    for (const section of conn.sections) {
      const label = document.createElement('label')
      label.className = 'library-toggle'
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.value = section.key
      box.checked = !disabled.has(section.key)
      const span = document.createElement('span')
      span.textContent = `${section.title} (${section.type === 'show' ? 'TV' : 'Movies'})`
      label.append(box, span)
      libraryToggles.append(label)
    }

    optInSaveList.onchange = () => {
      coll.saveList = optInSaveList.checked
      const currentPrefs = {
        sign: customSignInput.value.trim() || undefined,
        disabledSections: [...(coll.branding?.disabledSections ?? [])],
        saveList: optInSaveList.checked,
      }
      memoryPrefs.set(scopeKey(serverId), currentPrefs)
      if (optInSaveList.checked) {
        saveFavorites(serverId, coll.saved, accountId)
        if (keep) saveServerPrefs(serverId, currentPrefs, accountId)
      } else {
        clearFavorites(serverId, accountId)
        if (keep) saveServerPrefs(serverId, currentPrefs, accountId)
      }
      update(new Set())
    }

    saveBrandingBtn.onclick = () => {
      const sign = customSignInput.value.trim().slice(0, 60)
      const boxes = [...libraryToggles.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      const nextDisabled = new Set(boxes.filter((b) => !b.checked).map((b) => b.value))
      if (nextDisabled.size === conn.sections.length && conn.sections.length > 0) {
        status.textContent = 'Keep at least one library enabled.'
        return
      }
      coll.branding = { sign: sign || undefined, disabledSections: nextDisabled }
      const prefs = {
        sign: sign || undefined,
        disabledSections: [...nextDisabled],
        saveList: optInSaveList.checked,
      }
      memoryPrefs.set(scopeKey(serverId), prefs)
      if (keep) saveServerPrefs(serverId, prefs, accountId)
      onBrandingChange?.(sign || conn.server.name)
      update(new Set())
      status.textContent = 'Saved server sign and library settings.'
    }

    serverSettings.hidden = false
  }

  function showProfileSwitcher(homeUsers: HomeUser[]) {
    render(
      'Switch Plex Home profile',
      'Choose a profile. Switching clears previous metadata, artwork and cached lists so profiles stay isolated.',
    )
    for (const user of homeUsers) {
      const badges = [
        user.uuid === activeUser?.uuid ? 'Active' : '',
        user.restricted ? 'Restricted' : user.admin ? 'Admin' : 'Member',
        user.protected ? 'PIN required' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      action(
        user.title,
        () => {
          if (user.protected) {
            promptProfilePin(user, homeUsers)
          } else {
            void performProfileSwitch(user)
          }
        },
        badges,
      )
    }
    action('Back', () => servers())
  }

  function promptProfilePin(user: HomeUser, homeUsers: HomeUser[]) {
    render(
      `PIN for ${user.title}`,
      'Enter the 4-digit Plex Home PIN. Your PIN is sent directly to Plex and is never stored.',
    )
    pinForm.hidden = false
    pinInput.value = ''
    pinInput.focus()
    pinCancel.onclick = () => showProfileSwitcher(homeUsers)
    pinForm.onsubmit = (e) => {
      e.preventDefault()
      const pin = pinInput.value.trim()
      if (!/^\d{4}$/.test(pin)) {
        status.textContent = 'Enter a 4-digit numeric PIN.'
        pinInput.focus()
        return
      }
      pinInput.value = ''
      void performProfileSwitch(user, pin, () => promptProfilePin(user, homeUsers))
    }
  }

  async function performProfileSwitch(user: HomeUser, pin?: string, onRetry?: () => void) {
    await run(
      `Switching to ${user.title}`,
      'Clearing previous profile data and verifying access…',
      async (signal) => {
        const switched = await switchHomeUser(token, user.uuid, pin, signal)
        signal.throwIfAborted()
        // Isolate all in-memory and cached state so no artwork, lists, or
        // metadata from the previous profile can ever cross over.
        importing?.abort()
        importing = undefined
        locations.clear()
        lists.clear()
        memoryPrefs.clear()
        forgetCatalogCache()
        activeConnection = undefined
        activeCollection = undefined
        connected = false
        token = switched.token
        activeUser = switched.user
        savedServer = undefined
        // Never keep a remembered admin session when switching to a restricted profile.
        if (keep) {
          if (switched.user.restricted) {
            forget()
            keep = false
            warn(
              `Switched to restricted profile ${switched.user.title}. Session persistence was paused for privacy.`,
            )
          } else {
            remember(
              {
                token,
                accountId: switched.user.uuid,
                accountName: switched.user.title,
                restricted: switched.user.restricted,
              },
              sessionTtlMs,
            )
          }
        }
        servers(true)
      },
      () => servers(),
      onRetry ?? (() => void performProfileSwitch(user)),
    )
  }

  function servers(automatic = false) {
    void run('Choose a server', 'Finding your Plex servers…', async (signal) => {
      const [userInfo, available, homeUsers] = await Promise.all([
        fetchUser(token, signal),
        discover(token, signal),
        fetchHomeUsers(token, signal),
      ])
      signal.throwIfAborted()
      if (userInfo) {
        const previousAccountId = activeUser?.uuid
        activeUser = userInfo
        if (previousAccountId && previousAccountId !== userInfo.uuid) {
          locations.clear()
          lists.clear()
          forgetCatalogCache()
        }
        if (keep) {
          remember(
            {
              token,
              server: savedServer,
              accountId: userInfo.uuid,
              accountName: userInfo.title,
              restricted: userInfo.restricted,
            },
            sessionTtlMs,
          )
        }
      }
      const previous = available.find((s) => s.clientIdentifier === savedServer)
      if (automatic && (previous || available.length === 1)) {
        const chosen = previous ?? available[0]
        if (chosen) {
          select(chosen, false, !!previous)
          return
        }
      }
      const profileNote = activeUser
        ? `Signed in as ${activeUser.title}${activeUser.restricted ? ' (Restricted profile)' : ''}. `
        : ''
      status.textContent = available.length
        ? profileNote + 'Select a server to load all movie and TV libraries.'
        : profileNote +
          'No Plex servers found for this account. Check your shares or sign in with another account.'
      for (const s of available) action(s.name, () => select(s), s.owned ? 'Owned' : 'Shared')
      if (homeUsers.length > 1) {
        action(
          'Switch Plex Home profile',
          () => showProfileSwitcher(homeUsers),
          activeUser?.title ?? `${homeUsers.length} profiles`,
        )
      }
      action('Refresh servers', () => servers())
      showServerSettings()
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
    const scoped = scopeKey(key)
    const accountId = activeUser?.uuid
    const prefs = (keep ? loadServerPrefs(key, accountId) : undefined) ?? memoryPrefs.get(scoped) ?? {}
    const shouldSaveList = prefs.saveList ?? keep
    if (!lists.has(scoped)) lists.set(scoped, shouldSaveList ? favorites(key, accountId) : new Set())
    if (!locations.has(scoped)) locations.set(scoped, new Map())
    const branding = {
      sign: prefs.sign,
      disabledSections: prefs.disabledSections?.length
        ? new Set(prefs.disabledSections)
        : new Set<string>(),
    }
    const next = plexCollection(connection, locations.get(scoped)!, lists.get(scoped)!, keep, {
      accountId,
      accountName: activeUser?.title,
      restricted: activeUser?.restricted,
      branding,
      saveList: shouldSaveList,
    })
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
        activeConnection = connection
        activeCollection = next
        savedServer = key
        if (
          keep &&
          !remember(
            {
              token,
              server: key,
              accountId,
              accountName: activeUser?.title,
              restricted: activeUser?.restricted,
            },
            sessionTtlMs,
          )
        ) {
          next.remember = keep = false
          warn('Your browser couldn’t save this session. You can still browse this tab.')
        }
        updatePlexButtonLabel(server.name)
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
      const scanStarted = performance.now()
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
          recordDiagnostic('partial_import', authFailure?.status)
          report('Import incomplete. Open search to refresh.', false, true)
          warn('Couldn’t load ' + failed.join(', ') + '. Open search to retry.')
          return
        }
        // A partial scan cannot establish that a title or favorite was removed.
        const removed = next.floor.finish(seen)
        for (const saved of next.saved) if (!seen.has(saved)) next.saved.delete(saved)
        next.invalidate(removed)
        update(removed)
        if (next.saveList) {
          saveFavorites(key, next.saved, accountId)
        }
        if (
          keep &&
          !cached &&
          !cacheCatalog(
            connection,
            next.order.map((id) => next.items[id]).filter((item): item is PlexMovie => !!item),
            accountId,
          )
        )
          warn('Your catalog is too large to save. It will reload from Plex next time.')
        recordImportTiming(performance.now() - scanStarted, seen.size)
        report(seen.size + (seen.size === 1 ? ' title' : ' titles'), false)
      } catch (error) {
        if (active.aborted) return
        if (!entered) throw error
        recordDiagnostic('partial_import', error instanceof PlexError ? error.status : undefined)
        report('Import incomplete. Open search to refresh.', false, true)
        if (error instanceof PlexError && (error.status === 401 || error.status === 403))
          warn(error.message)
      } finally {
        if (importing?.signal === active) importing = undefined
      }
    }
    el('#account h1').textContent = 'Stocking the shelves'
    await scan(signal, restore && keep ? cachedCatalog(connection, accountId) : undefined)
  }

  const pending = takeLogin()
  const saved = remembered()
  if (wasSessionExpired()) {
    recordDiagnostic('session_expired')
    warn('Your remembered Plex sign-in expired and was cleared. Sign in again when ready.')
  }
  if (pending !== undefined) {
    panel.showModal()
    let save = false
    let ttl = DEFAULT_SESSION_TTL_MS
    try {
      save = sessionStorage.getItem(pendingChoice) === 'true'
      ttl =
        sessionStorage.getItem(pendingDuration) === '24h' ? SHORT_SESSION_TTL_MS : DEFAULT_SESSION_TTL_MS
      sessionStorage.removeItem(pendingChoice)
      sessionStorage.removeItem(pendingDuration)
    } catch {}
    void run(
      'Sign in with Plex',
      'Checking Plex approval…',
      async (signal) => {
        const granted = await completeLogin(pending, signal)
        signal.throwIfAborted()
        approved(granted, save, ttl)
      },
      undefined,
      login,
    )
  } else if (saved) {
    token = saved.token
    keep = true
    savedServer = saved.server
    if (saved.accountId) {
      activeUser = {
        id: saved.accountId,
        uuid: saved.accountId,
        title: saved.accountName ?? 'Plex User',
        restricted: Boolean(saved.restricted),
        admin: !saved.restricted,
        protected: false,
      }
    }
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
  clearSavedDataBtn.onclick = () => {
    forget()
    keep = false
    if (activeCollection) {
      activeCollection.remember = false
      activeCollection.saveList = false
    }
    optInSaveList.checked = false
    clearSavedDataBtn.hidden = true
    status.textContent =
      'Cleared all saved Plex tokens, cached metadata, lists and preferences from this browser.'
  }
  el('#account .close').onclick = () => panel.close()
  panel.onclose = () => {
    operation.abort()
    options.replaceChildren()
    resetPinForm()
    link.onclick = null
    link.removeAttribute('href')
    if (token && !connected) el('#plex span').textContent = 'My Plex'
  }
  signOut.onclick = () => {
    operation.abort()
    importing?.abort()
    clearPendingChoice()
    resetPinForm()
    token = ''
    activeUser = undefined
    activeConnection = undefined
    activeCollection = undefined
    locations.clear()
    lists.clear()
    memoryPrefs.clear()
    forget()
    location.reload()
  }
}
