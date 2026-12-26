# Phase 4 — Accounts, privacy and discovery

## Session lifecycle and privacy boundaries

- **Transient by default:** Leaving **Remember me on this device** unchecked keeps Plex tokens, server selections, and My List strictly in memory for the active tab.
- **Bounded remembered sessions:** Opting in stores the Plex account token with an explicit expiry (**7 days** default or **24 hours** short-lived option). Expired sessions are automatically cleared on startup with a clear recovery notice.
- **Revocation and recovery:** If Plex returns `401` or `403` during remembered-session restoration, Jungle Video clears all `aisle95:plex:*` keys from `localStorage` and guides the visitor to sign in again. The account dialog also links directly to Plex’s authorized devices page (`https://app.plex.tv/desktop/#!/settings/devices/pms`) and includes a **Clear saved browser data** action.
- **Plex Home profile isolation:** Switching profiles via `POST /api/v2/home/users/{uuid}/switch` (with a masked 4-digit PIN challenge when `protected: true`, never stored or logged) aborts in-flight imports, disposes previous textures/metadata, clears in-memory lists and cached catalog entries, and scopes storage keys by `(accountId, serverId)`. Switching to a restricted profile automatically pauses persistent session storage on shared devices.

## Discovery, pre-login trending store (#6) and Most Popular (#8)

- **Shared static snapshot pipeline:** `public/discovery.json` (refreshed by `scripts/refresh-discovery.mjs` and `.github/workflows/refresh-discovery.yml`) supplies trending/coming-soon titles and ranked popularity aggregates without embedding any API secrets in the client bundle.
- **Pre-login store (#6):** Over HTTP/HTTPS, Jungle Video loads `/discovery.json` to stock the pre-login shelves with Trending Across Networks and Coming Soon titles, surfacing network/release window badges on inspection and keying pre-login **My List** (`aisle95:list`) by stable identifiers. Portable `file://` builds and offline sessions fall back cleanly to the bundled 12-title offline demo catalog.
- **Most Popular tab (#8):** `readLibrary` requests `includeGuids=1` from Plex and extracts `imdb://`, `tmdb://`, and `tvdb://` IDs (including legacy `com.plexapp.agents.*` formats). Matching happens strictly in the browser via O(1) `Map` lookups with a normalized `title + year` fallback and graceful `audienceRating` backfill for niche or offline libraries—no user library metadata ever leaves the browser.

## Plex Watchlist synchronization evaluation

Jungle Video keeps **My List** opt-in and local/per-account rather than syncing directly with Plex’s cloud Watchlist (`discover.provider.plex.tv/library/sections/watchlist/all`) for now:

1. **Cross-origin & rate-limit reliability:** Plex’s Discover watchlist endpoint uses separate cloud GUIDs (`plex://movie/...`) and stricter CORS/rate-limiting rules than server library endpoints.
2. **Scope mismatch:** A visitor’s Plex Watchlist often contains titles not present on the currently connected owned or shared server, whereas Jungle Video’s **My List** acts as a rental basket for the active store.
3. **Future path:** Because `includeGuids=1` is now parsed on every Plex title, opt-in one-way Watchlist import (intersected client-side just like Most Popular) can be added cleanly in a future update without changing storage boundaries.
