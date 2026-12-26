# Aisle 95

_Your Plex library, back on tape._

[Enter Aisle 95](https://aisle95.netlify.app/) · [Roadmap](docs/roadmap.md) · [Start a phase](https://github.com/ss44/aisle-95/actions/workflows/start-phase.yml)

Walk through a ’90s video rental store, pick up a VHS case, and flip it over to read the back. Three shoppers roam the aisles. The demo has 12 fictional movies with original cover artwork.

![The New Releases display between the Action and Comedy shelves](docs/store.png)

## Phase 1

1. Choose **Sign in with Plex** and then **Continue to Plex**. Plex opens in the same tab.
2. Approve Aisle 95 on Plex. Plex returns you to the server list automatically. If your browser blocks tab storage, the app opens Plex separately and asks you to return manually.
3. Choose an owned or shared server and a movie or TV library. No server address or personal API key is required.
4. Browse 48 titles per aisle or search the entire selected library by title, year or genre. The wall sign shows your server name. The central rack shows the library name.
5. Choose **Open in Plex** to visit the selected item in Plex Web. You may need to sign in there. Play from the item page. Native app launch, automatic playback, individual episode selection and queues are future work.
6. Select the server name to change servers, change libraries or sign out of Aisle 95.

The 3D store uses WebGL 2. Browsers without WebGL can still browse the searchable catalog. The shopper button toggles the three characters. They start hidden if reduced motion is enabled.

## Privacy and connectivity

The public URL serves a static build. Each visitor authorizes their own account. The browser follows the [Plex PIN flow and server discovery protocol](https://developer.plex.tv/pms/). It sends account credentials only to Plex and uses the selected server’s access token for metadata and artwork. Access tokens stay in memory. During sign-in, the tab temporarily stores the PIN ID, client identifier and expiry so it can check approval when Plex redirects back. A device identifier and demo favorites can persist locally. Plex favorites in **My List** are local to the selected library for the current tab session.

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
npx playwright install chromium
npm test
```

Set `CHROMIUM_PATH` to use an existing Chromium installation. Browser tests cover desktop, touch, reduced motion, WebGL fallback and simulated Plex responses. No CI secrets or real accounts are needed. Testing an approved account on real servers remains a manual validation step.

## Releases and next phases

**Verify prototype** builds the app, runs the Chromium suite and validates the phase definitions on pushes to main and pull requests. Netlify hosts [the public store](https://aisle95.netlify.app/). The build command is `npm run build` and the publish directory is `dist`.

**Start a future phase** is a manual action. Choose a phase from 2 through 6 to create or reopen the link to its existing tracker. Check **Preview** to review the plan without writing an issue. See the [phase tasks and acceptance criteria](docs/roadmap.md).
