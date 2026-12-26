# Jungle Video roadmap

Phase 1 is the hosted prototype. Sign in to discover owned and shared Plex servers, choose a movie or TV library, walk past roaming shoppers, search all imported titles and open an item in Plex Web.

[Start a phase in GitHub Actions](https://github.com/ss44/jungle-video/actions/workflows/start-phase.yml) when you’re ready. Select **Run workflow**, keep the branch on **main**, and pick a phase. A run opens one issue with that phase’s tasks and acceptance checks. Running the same phase again links to the existing issue, including a closed one. Preview mode prints the plan without creating an issue. Starting a phase does not deploy code or automatically implement features.

## Phase 2 — Playback and TV navigation

The [Phase 2 tracker](https://github.com/ss44/jungle-video/issues/1) stays open for [live validation](https://github.com/ss44/jungle-video/blob/main/docs/phase-2-validation.md). Automated checks use simulated Plex responses.

- [ ] Test an approved Plex account on owned, shared, remote, local and relay connections. Record browser and client versions without tokens, server names or private titles.
- [x] Add a season and episode picker, special episodes, progress indicators, and next unwatched episode selection.
- [ ] Validate supported native Plex links and Plex Web routes on iOS, Android and desktop. Keep a working web fallback when the app is missing.
- [x] Prototype a user-initiated play queue and resume action on supported clients. Explain client selection, access failures and playback restrictions.
- [x] Preserve the selected server, shelf and tape when returning to the store during a session.

**Acceptance** A user can open the correct movie or individual episode from either an owned or a shared server. Playback controls only appear for capabilities demonstrated on that client.

## Phase 3 — Scalable stores and bigger libraries

The [Phase 3 tracker](https://github.com/ss44/jungle-video/issues/3) covers connected aisles and incremental imports. See the [simulated benchmark and validation notes](phase-3-validation.md).

- [x] Generate aisles, end caps, genre signs and a directory from library size, media types and metadata. Provide a compact layout for small collections.
- [x] Keep title locations stable across updates and add a way to jump from search to a physical shelf.
- [x] Stream metadata incrementally, cancel stale requests, update changes without a complete reload and support duplicate titles and editions.
- [x] Budget GPU memory with nearby shelf loading, texture eviction, batched geometry, lower detail at distance and adaptive render resolution.
- [x] Benchmark startup, walking speed, title coverage and memory for 10, 1,000 and 50,000 simulated titles on desktop and mobile.

**Acceptance** Every title has a reachable location. The first aisle is usable before a large import finishes, and memory stays bounded while walking across rooms.

## Phase 4 — Accounts, privacy and discovery

Help different people find something to watch and control what is remembered. See the [Phase 4 privacy and discovery notes](phase-4-privacy-discovery.md).

- [x] Evaluate short-lived Plex sessions, explicit remember-device consent, device revocation, expiry and recovery. Keep transient sessions as the default.
- [x] Support Plex Home user switching with profile restrictions and PIN challenges. Prevent data and cache crossover on shared devices.
- [x] Add sorting, watched status, filters, recently added, continue watching, collections and personalized staff picks.
- [x] Offer opt-in saved lists across visits, with clear per-account separation, removal and deletion controls. Evaluate Plex watchlist synchronization separately.
- [x] Add custom server branding, including a sign over the entrance, and settings for individual libraries.

**Acceptance** Switching accounts and restricted profiles never exposes the previous visitor’s artwork, lists or metadata. Clearing saved preferences is easy to verify.

## Phase 5 — Store atmosphere and accessibility

Expand the store experience while keeping the catalog easy to browse without movement. See the [Phase 5 atmosphere and accessibility notes](phase-5-atmosphere-accessibility.md) and tracker [#7](https://github.com/ss44/jungle-video/issues/7).

- [x] Route shoppers around generated shelves and each other, vary browsing behavior and improve close-range camera avoidance.
- [x] Add optional clerk interactions, themed displays, checkout details and original ambient effects with mute and volume controls.
- [x] Add a non-3D catalog toggle, gamepad support, configurable look sensitivity, larger labels, focus indicators and accessible movement instructions.
- [x] Test keyboard-only browsing, screen readers, contrast, reduced motion, long titles, translated metadata and right-to-left text.
- [x] Evaluate optional shared browsing with explicit invites and no exposure of another visitor’s Plex credentials or inaccessible titles.

**Acceptance** Browsing, inspection and handoff work without walking or audio. Motion and sound settings are independently controllable.

## Phase 6 — Reliability and release operations

Prepare a repeatable release process for wider testing. See the [security and privacy review](security-and-privacy-review.md), [self-hosting and release runbook](self-hosting-and-release.md), and [support and triage procedures](support-and-triage.md).

- [x] Expand automated coverage to Firefox and WebKit, mobile devices, poor networks, expired sessions, changing permissions and inaccessible artwork.
- [x] Add diagnostics for blocked local network access, stale server routes, relay fallback, server outages and partial imports. Keep reports free of private data.
- [x] Review browser security headers, authorization boundaries, third-party dependencies, privacy disclosures, artwork use and Plex branding requirements.
- [x] Automate staged releases with approval, smoke checks, release artifacts, versioned rollback and a documented self-hosting path.
- [x] Measure performance using opt-in, privacy-preserving diagnostics and define support and regression triage procedures.

**Acceptance** A clean checkout can reproduce a tested release, detect a broken deployment and roll back without needing anyone’s Plex credentials.
