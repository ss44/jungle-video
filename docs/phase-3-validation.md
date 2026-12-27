# Phase 3 validation

## Reproduce the checks

Use the same Node.js and Playwright setup as the [main test suite](../README.md#run-and-test).

```sh
npm run build
npm test
AISLE_BENCHMARK=1 npx playwright test tests/benchmark.spec.ts
```

The regular suite checks that every simulated movie and TV show gets a distinct position inside a shelf. It covers reordering, edits, re-entry, removals and reuse of vacancies. A browser test holds the second Plex response until the first aisle is usable, then checks that an open search gains both editions and that jumping to each shelf opens the intended Plex item. Another test interrupts a scan, retries and switches servers during the retry. The catalog-only test checks that editions are searchable after a refresh without WebGL.

The opt-in benchmark uses a simulated server and generated covers. It times server selection through two animation frames after the account dialog closes, then waits for the full import. It samples at least 25 rendered frames while moving right, including the first aisle crossing in multi-aisle stores. After six more jumps in those stores, it waits for artwork uploads to settle, measures memory and verifies that the last title opens from its physical shelf.

## Results

A headless Chromium 161 run on Linux used Intel Arc graphics via Mesa and ANGLE, reduced motion and a single synthetic genre. The run used the Chromium channel with `--use-angle=gl` and `--ignore-gpu-blocklist`. The default Playwright configuration may use software rendering. Desktop used a 1440 × 900 viewport. Mobile emulated a 390 × 844 touch viewport at 2× pixel density on the same GPU.

| Profile | Titles | First aisle (ms) | Complete (ms) | Walking FPS | p95 gap (ms) | Worst gap (ms) | Peak textures (MiB) | Final textures (MiB) | JS heap (MiB) |
| ------- | -----: | ---------------: | ------------: | ----------: | -----------: | -------------: | ------------------: | -------------------: | ------------: |
| Desktop |     10 |              339 |           347 |          30 |         33.4 |           33.4 |                13.3 |                 13.3 |           6.3 |
| Desktop |  1,000 |              450 |           457 |          30 |         33.4 |           33.4 |                31.9 |                 31.9 |          11.1 |
| Desktop | 50,000 |              274 |         2,607 |          30 |         33.4 |           33.5 |                35.7 |                 32.0 |          27.1 |
| Mobile  |     10 |              220 |           225 |          30 |         33.4 |           33.4 |                13.3 |                 13.3 |           6.7 |
| Mobile  |  1,000 |              329 |           336 |          30 |         33.4 |           33.5 |                22.8 |                 21.8 |          10.6 |
| Mobile  | 50,000 |              294 |         2,122 |          30 |         33.4 |           33.4 |                23.9 |                 21.8 |          26.6 |

Walking FPS counts animation timestamps with a WebGL clear. This browser delivered roughly 30 callbacks per second. The benchmark fails on duplicate renders within a frame or an estimated peak of 65 MiB or more. It estimates RGBA storage including mip levels from WebGL 2D texture allocations and deletions. This excludes framebuffers, geometry, decoded images, driver overhead and other browser memory. Heap samples follow garbage collection.

### Controlled walk

A separate desktop comparison used a fixed layout seed of 322, 50,000 generated titles, shoppers disabled and six seconds of rightward movement. The baseline was commit `195e1eb`. The longest observed gap between rendered frames during the walk fell from 266.7 ms to 33.5 ms. The maximum number of submissions per timestamp fell from seven to one, and estimated peak 2D texture storage during movement fell from 92.3 MiB to 40.3 MiB.

With shoppers enabled and Chromium’s frame-rate limit disabled, two more walks per build counted distinct animation timestamps with a render across six one-second windows. The baseline recorded 1,037 and 1,086. The updated build recorded 1,473 and 1,411 at the same 1440-pixel drawing width. The longest gaps in those updated runs were still 124 and 141 ms. The full test suite was running concurrently. These counts indicate rendering capacity under load and do not predict displayed FPS.

A separate check made three round trips of six aisles each way. With uploads settled, the first aisle returned to 24.4 MiB of estimated textures each time. The JavaScript heap after garbage collection measured 25.5, 25.7 and 25.7 MiB on return. Longer sessions still need testing.

Each of the six benchmark profiles ran once. Layouts vary in the six opt-in cases. The first-aisle time excludes sign-in and can precede the last artwork upload. These measurements describe browser rendering on this host. Physical display refresh, live artwork downloads and phone performance can differ.

## Scope and follow-up

- The renderer keeps up to five adjacent aisles in the scene. At most two use full case art. The search grid and tape dialog retain artwork separately while open. The searchable metadata and session location index grow with the collection.
- **Refresh libraries** scans metadata pages again. It applies changes by Plex rating key, leaves unchanged shelves in place and waits for a successful scan before removing missing titles. The app does not subscribe to server notifications. A failed scan may leave an earlier version of a title visible until the next successful refresh.
- Check real desktop and phone GPUs with actual artwork, long walks and repeated server switches. Confirm frame pacing, memory after returning to the first aisle, and that posters from the prior server disappear. Keep account data and private titles out of test reports.
