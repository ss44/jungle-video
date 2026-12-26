# Aisle 95

*Your Plex library, back on tape.*

Walk through a ’90s video rental store in your browser, pick up a VHS case, and flip it over to read the back.

![The New Releases display between the Action and Comedy shelves](docs/store.png)

## First prototype

The store contains 12 fictional movies with original cover artwork. Each is on the New Releases display, with extra copies on the genre shelves. Walk around the display to browse the Staff Picks spines. Search by title or genre and use **My List** to save movies in the current browser when local storage is available.

The store uses WebGL 2. Browsers without WebGL can still use the searchable catalog. The store has a fixed layout for now. Plex sign-in, media import, TV shows, adaptive floor plans, and playback are future work.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Walk | W A S D | On-screen joystick |
| Look around | Drag or use the arrow keys | Drag the scene |
| Pick up | Click a case | Tap a case |
| Flip | Click the case or press F | Tap the case |
| Browse adjacent titles | Left and right arrows | On-screen arrows |
| Put back | Esc or Put back | Put back |
| Find a movie | / or the search icon | Search icon |
| Return to New Releases | Home or the Aisle 95 logo | Aisle 95 logo |

## Run locally

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

For an offline copy, run `npm run build` and open `dist/index.html` in a browser. The build includes the artwork and fonts in a single file. No server, Plex account, or API key is needed.

## Test

```sh
npm run build
npx playwright install chromium
npm test
```

The browser tests open the built file directly. To use an existing Chromium installation, set `CHROMIUM_PATH` to its executable path.

## Connecting Plex next

The goal is to put the selected server’s name above the door and build each case from its artwork and metadata. The store should add rows as the collection grows. The next integration milestone is signing in and filling one shelf from a real library. Playback handoff needs testing across Plex clients before adding **Watch Now**.
