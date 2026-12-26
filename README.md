# Aisle 95

_Your Plex library, back on tape._

[Enter Aisle 95](https://aisle95.netlify.app/) · [Roadmap](docs/roadmap.md) · [Start a phase](https://github.com/ss44/aisle-95/actions/workflows/start-phase.yml)

Walk through a ’90s video rental store, pick up a VHS case, and flip it over to read the back. Three shoppers roam the aisles. The demo has 12 fictional movies with original cover artwork.

![The New Releases display between the Action and Comedy shelves](docs/store.png)

## Using the store

1. Choose **Sign in with Plex** and then **Continue to Plex**. Plex opens in the same tab.
2. Approve Aisle 95 on Plex. Plex returns you to the server list automatically. If your browser blocks tab storage, the app opens Plex separately and asks you to return manually.
3. Choose an owned or shared server and a movie or TV library. No server address or personal API key is required.
4. Start browsing as soon as the first batch arrives. Walk left or right along the front of the shelves to reach neighboring aisles. Select the aisle number to open the directory, or search the imported titles by name, year, genre or edition. Select **Find on shelf** on a tape to face its exact location.
5. Pick up a TV tape to choose a season and episode. The store suggests the most recently started regular episode or the first unwatched one. Season zero appears as **Specials**. Reopening a show in the same library remembers the episode you picked.
6. Open the movie or selected episode in **Plex Web** and start playback there. You may need to sign in again. Return to the original tab to find the same server, aisle and tape. Mobile users can also try opening the movie or series in the Plex app. Use the web link for a specific episode or if the app doesn’t open.
7. Select the server name to change servers, change libraries or sign out of Aisle 95.

The 3D store uses WebGL 2. Browsers without WebGL can still browse the searchable catalog. The shopper button toggles the three characters. They start hidden if reduced motion is enabled.

## Refreshing the shelves

Open search and select **Refresh library** to check for additions, edits and removals. The store reads the library in pages and updates the affected shelves in place. Search results grow during the import. If the connection drops, you can still browse the titles already loaded and retry from search.

Each Plex item keeps its shelf position for the life of the tab, including when you switch away from a library and return. Two editions with separate Plex IDs get separate locations. Signs show the most common primary genre on each shelf. Small collections start with just a center display. Larger collections add side shelves and connected aisles.

## Play on another device

This Phase 2 feature is experimental. Open a Plex player signed in to your account and select **Find a Plex player** on a movie or episode. Choose a trusted device. Only linked players reported by the selected server with playback, timeline and queue support appear. Aisle 95 checks for a response before offering playback.

**Play now**, **Resume** or **Start over** requests a new queue on the selected device and can interrupt existing playback. Resume uses the position Plex reported when the library or episode list loaded. A sent request does not guarantee playback. If a player is missing or playback fails, check the device, account permissions and remote playback restrictions, or open Plex Web.

See the [Phase 2 test plan](docs/phase-2-validation.md) for the remaining live checks.

## Privacy and connectivity

The public URL serves a static build. Each visitor authorizes their own account. The browser follows the [Plex PIN flow and server discovery protocol](https://developer.plex.tv/pms/). It sends account credentials only to Plex and uses the selected server’s access token for metadata, artwork and playback commands. Aisle 95 keeps account and server tokens in memory and sends them in request headers.

Remote playback requests a [temporary token from the selected server](https://developer.plex.tv/pms/). It grants the player your access to that server for up to 48 hours. The [Plex Companion command](https://github.com/plexinc/plex-media-player/wiki/Remote-control-API) carries this token in an HTTPS request URL, which can appear in server or proxy logs. Only use players you trust. Never share network captures or command URLs.

During sign-in, the tab temporarily stores the PIN ID, client identifier and expiry so it can check approval when Plex redirects back. A device identifier and demo favorites can persist locally. Plex favorites in **My List** are local to the selected library for the current tab session.

Reload or sign out to end the local session. This does not sign you out of Plex Web or revoke the app in Plex’s authorized devices. Share the store URL, never a temporary Plex approval link.

The browser needs a reachable HTTPS connection to the chosen server. Aisle 95 tries remote addresses and then Plex Relay, checking server identity before sending the server token. If neither works and Plex lists a secure local address, you can choose **Try local network**. Your browser may ask for local network permission. The app uses the addresses Plex lists for the selected server and does not scan for devices. You can decline and go back to choose another server. HTTP-only servers and connections blocked by DNS, browser policy or server configuration may be unavailable. Check access in Plex Web, retry, or choose a different server.

## Controls

| Action                       | Desktop                    | Touch              |
| ---------------------------- | -------------------------- | ------------------ |
| Walk                         | W A S D                    | On-screen joystick |
| Look around                  | Drag or use the arrow keys | Drag the scene     |
| Pick up                      | Click a case               | Tap a case         |
| Flip                         | Click the case or press F  | Tap the case       |
| Browse adjacent titles       | Left and right arrows      | On-screen arrows   |
| Put back                     | Esc or Put back            | Put back           |
| Find a title                 | / or the search icon       | Search icon        |
| Return to the center display | Home or the Aisle 95 logo  | Aisle 95 logo      |

## Run and test

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

For a portable build, run `npm run build`. The generated `dist/index.html` includes fonts and artwork. The demo works offline. Use HTTPS or localhost for Plex sign-in.

```sh
npm run build
npx playwright install chromium webkit
npm test
AISLE_WEBKIT=1 npm test
```

Set `CHROMIUM_PATH` to use an existing Chromium installation. Browser tests cover desktop, touch, reduced motion, WebGL fallback and simulated Plex responses. No CI secrets or real accounts are needed. Testing an approved account on real servers remains a manual validation step.

See the [Phase 3 benchmark](docs/phase-3-validation.md) for simulated libraries of 10, 1,000 and 50,000 titles.

## Releases and next phases

**Verify prototype** builds the app, runs the Chromium suite, checks mobile links in WebKit and validates the phase definitions on pushes to main and pull requests. Netlify hosts [the public store](https://aisle95.netlify.app/). The build command is `npm run build` and the publish directory is `dist`.

**Start a future phase** is a manual action. Choose a phase from 2 through 6 to create or reopen the link to its existing tracker. Check **Preview** to review the plan without writing an issue. See the [phase tasks and acceptance criteria](docs/roadmap.md).
