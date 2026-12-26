# Playback and TV navigation checks

Track results in [Phase 2](https://github.com/ss44/jungle-video/issues/1). The browser suite serves a production build and intercepts requests with fictional Plex responses. It can check the requested destination, device and position. It cannot confirm that a real account can access the title, that the OS opened an app or that playback started.

## Automated coverage

- Chromium on Linux covers owned and shared libraries, local and remote server identity checks, denied access and retry, paginated episodes, specials, progress, resuming and returning to a selected tape. The initial local run used Chromium 156.0.8078.159.
- The Android Chromium and iPhone WebKit profiles exercise relay fallback, the catalog without WebGL, movie and series app links and exact episode links in Plex Web. The test prints the engine version in the run log. Neither profile includes the native Plex app.
- Simulated Plex Companion responses cover player filtering, failed probes, transient authorization, queue creation, resume and start over. The prototype uses the selected server as a proxy. Players that require a direct connection may be unavailable.

## Live checks still needed

Use an approved Plex account on [the hosted Jungle Video store](https://junglevideo.netlify.app/). For each test record the OS, browser and version, Plex app and server versions, owned or shared, connection type, pass or fail and a brief symptom. Omit names, identifiers, titles, addresses, URLs, PINs, tokens and screenshots of private libraries.

| Environment                               | What to verify                                                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop, owned server over local HTTPS    | Open a movie from a later aisle in Plex Web. Return to the same server, aisle and tape. Check a special and a partially watched episode.                                  |
| Desktop, shared server over remote HTTPS  | Verify the same movie and episode handoff on accessible titles. Check that a denied request leaves a working way back.                                                    |
| Relay connection                          | Use a server available through Plex Relay. Check that search, episode selection and web links still work.                                                                 |
| iOS and Android, app installed            | Try a movie and a series in the native app. Check the selected episode in Plex Web separately. Verify return to the open tape.                                            |
| iOS and Android, app missing              | Check that the web link is usable before and after trying the app link.                                                                                                   |
| Linked player, owned and shared libraries | Choose a trusted, idle device. Confirm nothing starts on selection. Check the actual title and position after Resume, then Start over. Also try a movie with no progress. |
| Offline or incompatible player            | Confirm controls are withheld if the probe fails. Check that losing the player during a request leaves Plex Web available.                                                |

The optional mobile routes target movies and shows based on [reported Plex app behavior](https://forums.plex.tv/t/supported-deep-link-to-a-specific-library-items-detail-page-on-android-mobile-and-windows-desktop/944608). Record any app version that opens only the home screen. Keep the exact episode link in Plex Web until native episode handling is confirmed.
