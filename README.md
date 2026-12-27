# Jungle Video

_Your Plex library in a video store._

[Enter Jungle Video](https://junglevideo.netlify.app/) · [Run locally](#run-and-test) · [Roadmap](docs/roadmap.md) · [Start a phase](https://github.com/ss44/jungle-video/actions/workflows/start-phase.yml)

Jungle Video is a tribute to Jumbo Video, the Canadian video rental chain. Before signing in, you can walk through the store, pick up a VHS case, and flip it to read the synopsis. The online preview stocks featured movies and TV shows with real cover art. The portable build uses 12 fictional movies with original covers, and the online preview uses those movies when artwork is unavailable.

Sign in with Plex to stock the shelves with your own library and unlock search, My List, and the store controls.

![The New Releases display inside Jungle Video](docs/store.png)

## Using the store

1. Choose **Sign in with Plex**. On a trusted device, you can check **Remember me on this device** before choosing **Continue to Plex**. Plex opens in the same tab.
2. Approve Jungle Video on Plex. Plex returns you to the store automatically. If your browser blocks tab storage, the app opens Plex separately and asks you to return manually.
3. Choose an owned or shared server if you have more than one. Jungle Video automatically loads every accessible movie and TV library on that server. The loading indicator shows which library is loading and how many titles have arrived.
4. Browse as soon as the first batch arrives. Walk between aisles, select the aisle number to open the directory, or search across libraries by title, year, genre or edition. Select **Find on shelf** in a title’s details to face its exact location. The wall sign shows your server name.
5. Open a TV show to choose a season and episode. The store suggests the most recently started regular episode or the first unwatched one. Season zero appears as **Specials**. Reopening a show in the same session remembers the episode you picked.
6. Open the movie or selected episode in **Plex Web** and start playback there. You may need to sign in again. Return to the original tab to find the same server, aisle and title. Mobile users can also try opening the movie or series in the Plex app. Use the web link for a specific episode or if the app doesn’t open.
7. Select the server name to switch servers or sign out. Select the same server again to refresh the catalog or retry a library that failed.

The 3D store uses WebGL 2. Browsers without WebGL can still browse the searchable catalog. The shopper button toggles the three characters. They start hidden if reduced motion is enabled.

Featured cover art is sourced from [The Movie Database (TMDB)](https://www.themoviedb.org/).

## Refreshing the shelves

Open search and select **Refresh libraries** to check for additions, edits and removals. The store reads all movie and TV libraries in pages and updates the affected shelves in place. Search results grow during the import. If the connection drops, you can still browse the titles already loaded and retry from search. An incomplete import never replaces a saved catalog or removes missing titles from My List.

Each Plex item keeps its shelf position for the life of the tab, including when you switch away from a server and return. Two editions with separate Plex IDs get separate locations. Signs show the most common primary genre on each shelf. Small collections start with just a center display. Larger collections add side shelves and connected aisles.

## Play on another device

This Phase 2 feature is experimental. Open a Plex player signed in to your account and select **Find a Plex player** on a movie or episode. Choose a trusted device. Only linked players reported by the selected server with playback, timeline and queue support appear. Jungle Video checks for a response before offering playback.

**Play now**, **Resume** or **Start over** requests a new queue on the selected device and can interrupt existing playback. Resume uses the position Plex reported when the library or episode list loaded. A sent request does not guarantee playback. If a player is missing or playback fails, check the device, account permissions and remote playback restrictions, or open Plex Web.

See the [Phase 2 test plan](docs/phase-2-validation.md) for the remaining live checks.

## Privacy and connectivity

The store uses a static web app and an optional server identity check. Each visitor authorizes their own account. The browser follows the [Plex PIN flow and server discovery protocol](https://developer.plex.tv/pms/). It sends account credentials only to Plex and uses the selected server’s access token for metadata, artwork and playback commands. By default, tokens stay in memory and travel in request headers.

Remote playback requests a [temporary token from the selected server](https://developer.plex.tv/pms/). It grants the player your access to that server for up to 48 hours. The [Plex Companion command](https://github.com/plexinc/plex-media-player/wiki/Remote-control-API) carries this token in an HTTPS request URL, which can appear in server or proxy logs. Only use players you trust. Never share network captures or command URLs.

During sign-in, the tab temporarily stores the PIN ID, client identifier, expiry and remember-me choice for the redirect. A device identifier and demo favorites can persist locally.

**Remember me on this device** saves your Plex account token (with a selectable 7-day or 24-hour expiry), selected server ID, catalog metadata and per-account My List in this site’s local storage. Scripts running on this origin can read them. Leave this option unchecked on shared devices. On reload, Jungle Video checks expiry and access with Plex and reconnects to the server before using a matching catalog up to 15 minutes old. It fetches server credentials and artwork afresh. If space is limited, the app tries saving without synopses, then falls back to reloading titles from Plex. You can switch Plex Home profiles (with PIN protection when required), customize the entrance neon sign and per-library visibility, browse **Most Popular** (matched locally via Plex external GUIDs), **Continue Watching**, **Recently Added**, **Collections** and **Staff Picks**, or clear all saved browser data at any time.

**Sign out of Jungle Video** clears the remembered Plex data for this site. Without Remember me, reloading also ends the session. This does not sign you out of Plex Web or revoke the app in Plex’s authorized devices. Share the store URL, never a temporary Plex approval link.

### Server connections

Jungle Video tries remote HTTPS addresses and Plex Relay, checking the server identity before sending its access token. Some servers only allow Plex Web to read the anonymous identity response. If the browser cannot read it for a public IPv4 `plex.direct` address on port 32400, the app sends that origin and expected machine ID to its own `plex-identity` function. The function checks the server’s public HTTPS identity and returns a match or failure status. It receives no Plex token, library data or local address. Authenticated library requests go directly from the browser to Plex.

If remote access fails and Plex lists a secure local address, choose **Try local network**. Allow local network access in your browser’s site settings if prompted. For embedded browsers that deny this permission, run the app on localhost on the same network as the server. The app only tries addresses Plex lists for the selected server. HTTP-only servers and connections blocked by DNS, browser policy or server configuration may be unavailable.

## Controls

| Action                       | Desktop                       | Touch              |
| ---------------------------- | ----------------------------- | ------------------ |
| Walk                         | W A S D or Gamepad stick      | On-screen joystick |
| Look around                  | Drag, arrow keys, Gamepad     | Drag the scene     |
| Pick up                      | Click a case                  | Tap a case         |
| Flip                         | Click the case or press F     | Tap the case       |
| Browse adjacent titles       | Left and right arrows         | On-screen arrows   |
| Put back                     | Esc or Put back               | Put back           |
| Find a title                 | / or the search icon          | Search icon        |
| Teleport to a category       | M or the Teleport button      | Teleport button    |
| Ask the clerk for a pick     | Click clerk or Ask clerk      | Ask clerk button   |
| Return to the center display | Home or the Jungle Video logo | Jungle Video logo  |

## Run and test

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

For a portable build, run `npm run build`. The generated `dist/index.html` includes fonts and artwork. The demo works offline. Use HTTPS or localhost for Plex sign-in. The development and preview servers include the identity check. Hosting only the portable HTML omits this fallback.

```sh
npm run build
npx playwright install chromium webkit
npm test
AISLE_WEBKIT=1 npm test
```

Set `CHROMIUM_PATH` to use an existing Chromium installation. Browser tests cover desktop, touch, reduced motion, WebGL fallback and simulated Plex responses. No CI secrets or real accounts are needed. Testing an approved account on real servers remains a manual validation step.

See the [Phase 3 benchmark](docs/phase-3-validation.md) for simulated libraries of 10, 1,000 and 50,000 titles.

## Releases and next phases

**Verify prototype** builds the app, checks formatting, runs `npm run smoke`, runs the Chromium suite, checks cross-browser support in Firefox, checks mobile links in WebKit and validates the phase definitions on pushes to main and pull requests. **Staged release and rollback** builds reproducible artifacts with SHA-256 checksums, gates production promotion on environment approval, and supports versioned rollbacks without Plex credentials. See the [self-hosting and release runbook](docs/self-hosting-and-release.md), [security and privacy review](docs/security-and-privacy-review.md), and [support and triage guide](docs/support-and-triage.md).

The public store runs on Netlify. The build command is `npm run build && npm run smoke`, the publish directory is `dist`, and the identity helper lives in the default `netlify/functions` directory.

_Jungle Video is an independent project and is not affiliated with or endorsed by Plex, Inc._

**Start a future phase** is a manual action. Choose a phase from 2 through 6 to create or reopen the link to its existing tracker. Check **Preview** to review the plan without writing an issue. See the [phase tasks and acceptance criteria](docs/roadmap.md).
