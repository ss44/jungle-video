# Phase 3 validation

## Reproduce the checks

Use the same Node.js and Playwright setup as the [main test suite](../README.md#run-and-test).

```sh
npm run build
npm test
AISLE_BENCHMARK=1 npx playwright test tests/benchmark.spec.ts
```

The regular suite checks that every simulated movie and TV show gets a distinct position inside a shelf. It covers reordering, edits, re-entry, removals and reuse of vacancies. A browser test holds the second Plex response until the first aisle is usable, then checks that an open search gains both editions and that jumping to each shelf opens the intended Plex item. Another test interrupts a scan, retries and switches servers during the retry. The catalog-only test checks that editions are searchable after a refresh without WebGL.

The opt-in benchmark uses a simulated server and generated covers. It selects a server with one movie library, measures the wait for the first aisle and the full import, then samples 24 animation frames while moving right. In multi-aisle stores it walks across the first boundary and advances six more aisles with the controls. It then searches for the last title and reopens it from its physical shelf.

## Results

One run used Chromium 156 with software WebGL on a shared Linux host, reduced motion and no live Plex account. Desktop used a 1440 × 900 viewport. Mobile used a 390 × 844 touch viewport at 2× pixel density. Other tests ran concurrently, so the timings reflect CPU contention. Frame rates were low on this host. A physical phone and a desktop GPU still need testing.

| Profile | Titles | First aisle (s) | Complete (s) | Walking FPS | Peak textures (MiB) | Final textures (MiB) | JS heap (MiB) |
| ------- | -----: | --------------: | -----------: | ----------: | ------------------: | -------------------: | ------------: |
| Desktop |     10 |            2.64 |         2.65 |         1.7 |                18.0 |                 18.0 |           5.5 |
| Desktop |  1,000 |            2.64 |         2.67 |         1.0 |                76.0 |                 54.9 |           8.8 |
| Desktop | 50,000 |            3.61 |         8.21 |         0.9 |                75.1 |                 54.9 |          21.8 |
| Mobile  |     10 |            2.07 |         2.08 |         1.7 |                18.5 |                 18.5 |           5.5 |
| Mobile  |  1,000 |            1.60 |         1.61 |         1.7 |                58.7 |                 26.8 |           8.1 |
| Mobile  | 50,000 |            1.99 |         4.84 |         1.9 |                58.7 |                 26.8 |          21.2 |

The first-aisle timer starts when selecting the server and ends two animation frames after the account dialog closes. Total time includes waiting for those frames. Startup excludes the demo and Plex sign-in. Walking speed is measured in frames per second. The heap sample is taken after garbage collection. Texture figures estimate RGBA storage including mip levels from WebGL 2D texture allocations and deletions. They exclude framebuffers, geometry, decoded images, driver overhead and other browser memory. The test fails if the measured peak reaches 125 MiB.

## Scope and follow-up

- The renderer keeps up to five adjacent aisles in the scene. At most two use full case art. The search grid and tape dialog retain artwork separately while open. The searchable metadata and session location index grow with the collection.
- **Refresh libraries** scans metadata pages again. It applies changes by Plex rating key, leaves unchanged shelves in place and waits for a successful scan before removing missing titles. The app does not subscribe to server notifications. A failed scan may leave an earlier version of a title visible until the next successful refresh.
- Check real desktop and phone GPUs with actual artwork, long walks and repeated server switches. Confirm frame pacing, memory after returning to the first aisle, and that posters from the prior server disappear. Keep account data and private titles out of test reports.
