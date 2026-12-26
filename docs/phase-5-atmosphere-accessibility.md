# Phase 5 — Store atmosphere, navigation and accessibility

## Store navigation and wayfinding (#7)

- **Natural alphabetical shelving:** `Floor` orders titles across libraries and editions using `Intl.Collator('en', { numeric: true, sensitivity: 'base' })` while keeping item IDs stable for covers, favorites, and open cases. As imports arrive or titles move, `updateLocation()` refreshes **Find on shelf** live.
- **Connected per-visit layouts & wayfinding:** `Layout` generates non-overlapping multi-room aisles with reciprocal exits, colored floor guide runners (`src/wayfinding.ts`), hanging `AISLE N` signs, north-up wall maps, ceiling maps, and shelf labels (`Shelf A`, `Shelf B`, `Shelf C`) that match at every turn.
- **Teleport (`M`):** Keyboard (`M`) and touch (**Teleport** button) open the interactive north-up room map and one-click category grid, letting visitors jump straight to any category (or shuffled pre-login section) without sifting through raw aisle lists.

## Living store, shoppers, clerk and ambient audio

- **Costumed shoppers with obstacle & camera avoidance:** Six original costumed characters (`pilot`, `detective`, `alien`, `diver`, `cowboy`, `director`) dynamically steer around generated rack obstacles, maintain shopper-to-shopper separation, vary browsing gestures (scanning shelves and inspecting tapes), and sidestep close-range camera approaches.
- **Clerk & checkout details:** The checkout counter includes a retro clerk, return slot, and display details. Clicking the clerk or selecting **Ask clerk** suggests an unwatched or featured title from the active store.
- **Original Web Audio (`src/audio.ts`):** Procedurally synthesized ambient pads and tactile tape/UI sound effects start muted by default. Ambient sound, sound effects, master volume, shoppers, and reduced motion are independently controllable in **Store settings**.

## Accessibility, non-3D mode and internationalization

- **Non-3D catalog mode:** Visitors can toggle **Catalog-only mode** from the header or **Store settings** at any time to browse, search, filter, inspect, and launch Plex playback without 3D movement or WebGL rendering overhead.
- **Gamepad & sensitivity:** Gamepad controllers (left stick walk, right stick look, A/B/X/Y/bumpers) and mouse/keyboard look sensitivity (`0.4×–2.5×`) are configurable without idle polling when no controller is connected.
- **Readability & RTL:** **Larger labels**, **High-contrast focus & borders**, semantic ARIA landmarks/roles, keyboard-only navigation, `overflow-wrap: anywhere` for long titles, and `dir="auto"` support right-to-left scripts and translated Plex metadata.

## Optional shared browsing evaluation

Jungle Video evaluated real-time peer/server co-browsing vs. explicit static invites and ships an explicit **Share invite link** (`src/invite.ts`) in **My List**:

- **Zero credential or library exposure:** Invite links encode only public external IDs (`imdb`/`tmdb`/`tvdb`) or `title + year` pairs in the URL fragment (`#invite=...`)—never Plex tokens, server identifiers, or private URLs.
- **Recipient-side intersection:** Opening an invite matches strictly against the recipient’s own accessible library. Inaccessible titles from the sender’s server are never displayed, requested, or leaked.
- **Why no live multiplayer relay:** Live co-browsing rooms would require signaling infrastructure and risk leaking private watching activity across shared servers; explicit public-ID shelf invites achieve safe recommendation sharing with zero backend state.
