# AGENTS.md — Jungle Video Engineering & Code Quality Guardrails

Every change to **Jungle Video** must preserve reliability, security, privacy, performance, and clarity. Treat every rule below as a hard requirement, not a suggestion.

---

## 1. Security & Privacy (Non-Negotiable)

### Credentials & Tokens

- **Never leak persistent tokens:** Persistent Plex account (`authToken`) and server (`accessToken`) credentials must travel **only** in request headers (`X-Plex-Token`) — never in URL query strings, logs, console output, error messages, test snapshots, or HTML attributes.
- **Transient-only Companion playback:** Plex Companion `playMedia` commands may only carry a server-issued `transient-*` delegation token (never fall back to or substitute `server.accessToken` or the account token, even on error).
- **Explicit persistence consent:** Keep Plex tokens in memory by default. Only persist session/catalog/favorites in `localStorage` when **Remember me** is explicitly enabled. Never persist server access tokens or PIN approval codes.
- **Complete cleanup:** Sign-out and aborted sign-ins must clear all `aisle95:plex:*` keys and transient `sessionStorage` login keys (`aisle95:pending-login`, `aisle95:remember-login`).

### Network, SSRF & Local-Network Boundaries

- **Verified origins only:** Never send authenticated requests to an unverified origin, a device-provided host, or an arbitrary URL from Plex metadata. Poster paths must strictly match `/^\/library\/metadata\/\d+\/thumb(?:\/\d+)?$/`.
- **Strict local/private classification:** Classify non-public targets with `ipaddr.js` via `localHost()` in `src/plex.ts` (including RFC1918, loopback, link-local, CGNAT `100.64.0.0/10`, multicast/reserved/benchmarking ranges, IPv6 ULA/link-local/loopback/unspecified, IPv4-mapped IPv6, `.plex.direct` IPv4/IPv6 labels, and intranet/single-label hostnames). Never bypass the user's explicit **Try local network** consent gate.
- **Serverless identity helper (`netlify/functions/plex-identity.mjs`):**
  - Never forward tokens, browser headers, arbitrary paths, or local/private addresses.
  - Enforce a hard streaming request byte cap (never trust `Content-Length` alone; block chunked/malformed payloads with `413`).
  - Enforce same-origin checks (`Origin`, `Sec-Fetch-Site`), per-IP rate limiting, bounded response size, DNS lookup timeouts, `redirect: 'error'` / no redirects, and strict `publicAddress()` IPv4 unicast validation.
  - Handle both JSON and XML `/identity` responses without returning any server response body to callers.
  - Keep the Vite dev/preview middleware in `vite.config.ts` exact-path matched and wrapped in `try/catch`.

### Content Security Policy & DOM Safety

- **Zero `'unsafe-inline'`:** Maintain the security headers in `netlify.toml` and the SHA-256 CSP header generator in `vite.config.ts` (`dist/_headers`). Never add `'unsafe-inline'`, `eval`, `new Function`, inline `on*` event attributes, or inline `style="..."` HTML attributes.
- **No unsafe HTML injection:** Populate all user/server metadata with `textContent` or DOM element creation — never `innerHTML`, `outerHTML`, or `insertAdjacentHTML`. Use Lucide's `createElement()` for dynamic icons instead of `innerHTML` + full-document rescans.

### Untrusted Data & Storage Validation

- Treat all Plex responses (JSON and XML), `localStorage`, and `sessionStorage` entries as untrusted.
- Always wrap `JSON.parse` (or `.json().catch(() => null)`), verify objects are non-null before property reads, and verify XML responses have no `<parsererror>` and match the expected root tag (`MediaContainer`).
- Validate numeric metadata (`duration`, `offset`, `parentIndex`, `index`, `expiresIn`, `totalSize`, cached timestamps) with `Number.isFinite` and non-negative bounds (reject negative/future cache ages).
- Handle `localStorage` `QuotaExceededError` gracefully: evict the disposable catalog cache before failing small writes (`remember()`, `saveFavorites()`).

---

## 2. TypeScript, State & Concurrency

### Strict Type Safety

- Never relax `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`).
- Respect sparse arrays: `Floor.items` deletes vacated slots (`delete this.items[id]`). Always guard indexed reads (`items[id]`) and avoid blind `!` non-null assertions on dynamic lookups or DOM queries (`el()` in `src/dom.ts` throws loudly if an element is missing).
- Drive state logic from explicit flags or discriminated types (`collection.connection`, `connected`), never from visible UI text or optional display strings (`collection.server` may be empty).

### Cancellation, Races & Ownership

- **Every async flow must accept and honor `AbortSignal`:** Cancel timers immediately on abort (no dangling `setTimeout` sleeps), check `signal.aborted` before mutating DOM/state after every `await`, and bail early if an `AbortSignal` is already aborted on entry.
- **No cross-operation clobbering:** Never let an older or background operation's `finally`/`catch` block mutate shared dialog UI belonging to a newer operation (compare active `operation.signal === signal`).
- **Preserve active work until replacement succeeds:** Do not abort a running background import or tear down an active view until the replacement server/view actually succeeds.
- **Register before release:** When replacing ref-counted resources (aisles, search grids, inspected tapes), attach the new owner's `posters()` controller **before** aborting the previous one so shared textures and in-flight requests are not evicted and re-downloaded.
- **Deduplicate in-flight requests:** Concurrent callers requesting the same poster must share a single in-flight fetch tied to ref-counted disposal.
- **Refresh means fresh:** **Refresh libraries** must re-fetch `/library/sections` before scanning sections, and multi-library auth failures (`401`/`403`) must not be swallowed into generic messages.

---

## 3. 3D Rendering, Memory & Performance

### GPU & Heap Resource Hygiene

- **Dispose everything dynamic:** Every dynamically created `THREE.BufferGeometry`, `THREE.Material`, and `THREE.Texture` must be disposed when an aisle or store is unloaded.
- **Never leak pre-merge geometries:** Immediately `.dispose()` every cloned/non-indexed geometry in `parts` right after `mergeGeometries(parts)`, and guard against `mergeGeometries()` returning `null`.
- **Cache static procedural textures:** Do not regenerate static room textures (`carpet`, `ceiling`, `wood`, `fade`) on server switches, and avoid heavy per-pixel `fillRect` loops on the main thread (use `ImageData`).

### Frame Budget & Scalability (Up to 50,000+ Titles)

- **On-demand rendering:** Do not spin `requestAnimationFrame` unconditionally when idle, hidden (`document.hidden`), or behind open dialogs. Schedule frames only while dirty, moving, or animating visible shoppers.
- **Zero layout thrashing on input:** Never force synchronous reflows (`offsetWidth`/`offsetHeight`) on every `pointermove` pixel; cache dimensions and re-measure only when content changes.
- **Precompute search data:** Avoid O(N) array allocations and string joins per keystroke; cache lowercase search haystacks per item.
- **Resilience:** Guard `resize()` against zero viewport dimensions, handle `webglcontextlost` / `webglcontextrestored`, resolve obstacle collisions safely even when centered (`v < 0 ? -1 : 1`, never `Math.sign(0)`), skip vacated aisles in navigation, and keep the full catalog usable without WebGL 2.

---

## 4. Accessibility, Input & CSS

- **Semantic HTML & ARIA:**
  - Every `<dialog>` must have `aria-label` or `aria-labelledby`.
  - Never put `role="status"` on an interactive `<button>` (separate the live status text from the dismiss button).
  - Preserve visible `:focus-visible` outlines on all focusable controls, including `<canvas id="world">`.
- **Keyboard & Dialog Safety:**
  - Use physical `e.code` (`KeyW`/`KeyA`/`KeyS`/`KeyD`) for movement so non-QWERTY and non-Latin layouts work.
  - Ignore single-key shortcuts (`f`, `/`, arrows) when `ctrlKey`, `altKey`, or `metaKey` is pressed, and exempt all interactive elements (`a, button, input, select, textarea, [role="button"]`) from global `Enter` handling.
  - Guard `dialog.showModal()` with `if (!dialog.open)`, ignore single-item/empty-order arrow skips, and require backdrop clicks to both start and end on the backdrop.
  - Handle fullscreen promise rejections cleanly.
- **CSS Hygiene:** Keep `src/style.css` consolidated — merge responsive rules into existing `@media` blocks rather than appending duplicate/conflicting overrides.

---

## 5. Code Structure & Maintainability

- **Single source of truth:** Share physical layout constants (`src/floor.ts` ↔ `src/store.ts`) and media/genre labeling helpers (`mediaLabel`, `genre`) instead of duplicating magic numbers or logic.
- **Small, cohesive units:** Avoid growing monolithic setup closures or multi-hundred-line builders. Extract pure helpers for parsing, geometry baking, layout math, and validation.
- **Clean up handlers:** Remove or nullify transient DOM handlers on dialog close / `AbortSignal` abort, and close stale dialogs or abort active loads on `setCollection()`.

---

## 6. Verification & Definition of Done

Before committing or opening a PR, every change must pass **all** of the following:

1. **Formatting:** `npx prettier --check .` (or format touched files with Prettier matching `.prettierrc`).
2. **Typecheck & Build:** `npm run build` (`tsc --noEmit && vite build`) succeeds with zero errors, and `dist/_headers` contains a strict SHA-256 CSP without `'unsafe-inline'`.
3. **Automated Tests:** Run the full Playwright suite (`npm test`, and `AISLE_WEBKIT=1 npm test` where WebKit dependencies are available).
4. **Regression Tests Required:** Every bug fix, security hardening, or new user-facing behavior must include a focused automated test in `tests/` that fails without the fix.
5. **Roadmap Checks:** If `docs/roadmap.md` or `scripts/start-phase.mjs` changes, validate phases 2–6 with `PHASE=<n> PREVIEW=true node scripts/start-phase.mjs`.
6. **Clean Diff:** Never commit `node_modules/`, `dist/`, `test-results/`, credentials, tokens, or real Plex library data.
