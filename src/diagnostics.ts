// Privacy-preserving local diagnostics and opt-in performance telemetry.
// Never records tokens, server names, IP addresses, machine identifiers, or titles.

export type DiagnosticCode =
  | 'remote_failed'
  | 'stale_route'
  | 'relay_fallback'
  | 'identity_proxy_used'
  | 'local_permission_denied'
  | 'local_failed'
  | 'server_outage'
  | 'partial_import'
  | 'auth_revoked'
  | 'session_expired'
  | 'artwork_fallback'

export type DiagnosticEvent = {
  time: string
  code: DiagnosticCode
  status?: number
  hint: string
}

export type PerformanceMetrics = {
  startupMs?: number
  frameSamples: number
  avgFps?: number
  minFps?: number
  scaleAdjustments: number
  lastImportMs?: number
  lastImportCount?: number
}

const HINTS: Record<DiagnosticCode, string> = {
  remote_failed: 'Direct remote HTTPS route did not respond; tried fallback routes if available.',
  stale_route: 'Server connection timed out or returned a mismatched identity; refresh server list.',
  relay_fallback: 'Connected via Plex Relay after direct remote addresses were unreachable.',
  identity_proxy_used: 'Verified public plex.direct identity through the static identity helper.',
  local_permission_denied:
    'Browser blocked local network access; allow site local-network permission or use localhost.',
  local_failed: 'Local HTTPS route could not be reached on this network.',
  server_outage: 'Server returned an upstream 5xx error or timed out during library access.',
  partial_import: 'One or more library sections failed to load; already-loaded titles remain browsable.',
  auth_revoked: 'Plex returned 401/403; saved credentials were cleared so you can sign in again.',
  session_expired: 'Remembered session passed its expiry timestamp and was cleared automatically.',
  artwork_fallback: 'One or more poster images were inaccessible; procedural VHS covers were used.',
}

const MAX_EVENTS = 40
const events: DiagnosticEvent[] = []
let perfEnabled = false
let fpsSum = 0
const perf: PerformanceMetrics = {
  frameSamples: 0,
  scaleAdjustments: 0,
}

const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

export function onDiagnosticsChange(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function recordDiagnostic(code: DiagnosticCode, status?: number) {
  const safeStatus =
    typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
      ? status
      : undefined
  events.push({
    time: new Date().toISOString(),
    code,
    ...(safeStatus !== undefined ? { status: safeStatus } : {}),
    hint: HINTS[code],
  })
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
  notify()
}

export function getDiagnostics(): readonly DiagnosticEvent[] {
  return events
}

export function clearDiagnostics() {
  events.length = 0
  fpsSum = 0
  perf.frameSamples = 0
  perf.avgFps = undefined
  perf.minFps = undefined
  perf.scaleAdjustments = 0
  perf.lastImportMs = undefined
  perf.lastImportCount = undefined
  notify()
}

export function setPerformanceDiagnostics(enabled: boolean) {
  perfEnabled = enabled
  if (!enabled) {
    fpsSum = 0
    perf.frameSamples = 0
    perf.avgFps = undefined
    perf.minFps = undefined
    perf.scaleAdjustments = 0
  }
  notify()
}

export function isPerformanceDiagnosticsEnabled() {
  return perfEnabled
}

export function recordStartup(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return
  perf.startupMs = Math.round(ms)
}

export function recordFrameSample(fps: number, scaled: boolean) {
  if (!perfEnabled || !Number.isFinite(fps) || fps <= 0) return
  perf.frameSamples++
  fpsSum += fps
  perf.avgFps = Math.round((fpsSum / perf.frameSamples) * 10) / 10
  perf.minFps =
    perf.minFps === undefined
      ? Math.round(fps * 10) / 10
      : Math.min(perf.minFps, Math.round(fps * 10) / 10)
  if (scaled) perf.scaleAdjustments++
}

export function recordImportTiming(ms: number, count: number) {
  if (!perfEnabled || !Number.isFinite(ms) || ms < 0) return
  perf.lastImportMs = Math.round(ms)
  perf.lastImportCount = Math.max(0, Math.floor(count))
  notify()
}

export function buildPrivacySafeReport(webgl2: boolean) {
  return {
    app: 'Aisle 95',
    generatedAt: new Date().toISOString(),
    privacyNotice:
      'Redacted local diagnostic report. Contains no Plex tokens, server names, IP addresses, machine IDs, or private library titles.',
    environment: {
      webgl2,
      viewport:
        typeof innerWidth === 'number' && typeof innerHeight === 'number'
          ? `${innerWidth}x${innerHeight}`
          : 'unknown',
      reducedMotion:
        typeof matchMedia === 'function'
          ? matchMedia('(prefers-reduced-motion: reduce)').matches
          : false,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    },
    events: events.map((e) => ({ ...e })),
    ...(perfEnabled ? { performance: { ...perf } } : { performance: 'disabled (opt-in)' }),
  }
}
