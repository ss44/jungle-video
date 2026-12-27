# Using Jungle Video

[Enter Jungle Video](https://junglevideo.netlify.app/) on desktop or mobile. The welcome screen shows a tour of the store with featured movies and TV shows. The portable preview uses 12 fictional movies with original covers. The online tour also uses those covers when featured artwork is unavailable.

## Sign in and browse

1. Choose **Sign in with Plex**. On a trusted device, you can check **Remember me on this device** before choosing **Continue to Plex**. Plex opens in the same tab.
2. Approve Jungle Video on Plex. Plex returns you to the store automatically. If your browser blocks tab storage, the app opens Plex separately and asks you to return manually.
3. Choose an owned or shared server if you have more than one. Jungle Video automatically loads every accessible movie and TV library on that server. The loading indicator shows which library is loading and how many titles have arrived.
4. Browse as soon as the first batch arrives. Walk between aisles, select the aisle number to open the directory, or search across libraries by title, year, genre or edition. Select **Find on shelf** in a title’s details to face its exact location. The wall sign shows your server name.
5. Open a TV show to choose a season and episode. The store suggests the most recently started regular episode or the first unwatched one. Season zero appears as **Specials**. Reopening a show in the same session remembers the episode you picked.
6. Open the movie or selected episode in **Plex Web** and start playback there. You may need to sign in again. Return to the original tab to find the same server, aisle and title. Mobile users can also try opening the movie or series in the Plex app. Use the web link for a specific episode or if the app doesn’t open.
7. Select the server name to switch servers or sign out. Select the same server again to refresh the catalog or retry a library that failed.

The 3D store uses WebGL 2. Browsers without WebGL can still browse the searchable catalog. The shopper button toggles the three characters. They start hidden if reduced motion is enabled.

Featured cover art comes from [The Movie Database (TMDB)](https://www.themoviedb.org/).

## Refreshing the shelves

Open search and select **Refresh libraries** to check for additions, edits and removals. The store reads all movie and TV libraries in pages and updates the affected shelves in place. Search results grow during the import. If the connection drops, you can still browse the titles already loaded and retry from search. An incomplete import never replaces a saved catalog or removes missing titles from My List.

Each Plex item keeps its shelf position for the life of the tab, including when you switch away from a server and return. Two editions with separate Plex IDs get separate locations. Signs show the most common primary genre on each shelf. Small collections start with just a center display. Larger collections add side shelves and connected aisles.

## Play on another device

Remote playback is experimental. Open a Plex player signed in to your account and select **Find a Plex player** on a movie or episode. Choose a trusted device. Only linked players reported by the selected server with playback, timeline and queue support appear. Jungle Video checks for a response before offering playback.

**Play now**, **Resume** or **Start over** requests a new queue on the selected device and can interrupt existing playback. Resume uses the position Plex reported when the library or episode list loaded. A sent request does not guarantee playback. If a player is missing or playback fails, check the device, account permissions and remote playback restrictions, or open Plex Web.

See the [Phase 2 test plan](phase-2-validation.md) for the remaining live checks.

## Privacy and connectivity

The store uses a static web app and an optional server identity check. Each visitor authorizes their own account. The browser follows the [Plex PIN flow and server discovery protocol](https://developer.plex.tv/pms/). It sends account credentials only to Plex and uses the selected server’s access token for metadata, artwork and playback commands. By default, tokens stay in memory and travel in request headers.

Remote playback requests a [temporary token from the selected server](https://developer.plex.tv/pms/). It grants the player your access to that server for up to 48 hours. The [Plex Companion command](https://github.com/plexinc/plex-media-player/wiki/Remote-control-API) carries this token in an HTTPS request URL, which can appear in server or proxy logs. Only use players you trust. Never share network captures or command URLs.

During sign-in, the tab temporarily stores the PIN ID, client identifier, expiry and remember-me choice for the redirect. A device identifier and display preferences can persist locally.

**Remember me on this device** saves your Plex account token (with a selectable 7-day or 24-hour expiry), selected server ID, catalog metadata and per-account My List in this site’s local storage. Scripts running on this origin can read them. Leave this option unchecked on shared devices. On reload, Jungle Video checks expiry and access with Plex and reconnects to the server before using a matching catalog up to 15 minutes old. It fetches server credentials and artwork afresh. If space is limited, the app tries saving without synopses, then falls back to reloading titles from Plex.

You can switch Plex Home profiles (with PIN protection when required), customize the entrance neon sign and per-library visibility, browse **Most Popular** (matched locally via Plex external GUIDs), **Continue Watching**, **Recently Added**, **Collections** and **Staff Picks**, or clear all saved browser data at any time.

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

_Jungle Video is an independent project and is not affiliated with or endorsed by Plex, Inc._
