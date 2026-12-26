# Support, Diagnostics & Regression Triage Procedures

## Privacy-First Support Rules

- **Never ask users for Plex tokens, HAR network captures, server URLs, or private library lists.**
- Ask reporters to open **Store settings → Diagnostics & Privacy**, optionally enable **Opt in to local performance measurements**, reproduce the issue, and paste the **Copy privacy-safe report** JSON.
- Reports include only sanitized event codes (`remote_failed`, `relay_fallback`, `stale_route`, `local_permission_denied`, `server_outage`, `partial_import`, `auth_revoked`, `session_expired`, `artwork_fallback`), HTTP status classes, viewport/WebGL capability, and optional local FPS/import timings.

## Severity & Response Targets

| Severity                    | Definition                                                                           | Required Action                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0 — Security / Privacy** | Token leakage, CSP regression, SSRF bypass, cross-profile data crossover             | Roll back immediately via `release.yml`, add regression test in `tests/security-and-bugs.spec.ts` or `tests/reliability.spec.ts` before re-release |
| **P1 — Broken Core Flow**   | Sign-in, library import, search, tape inspection, or Plex Web handoff broken         | Reproduce with `tests/plex-mock.ts`, fix and verify across Chromium/Firefox/WebKit                                                                 |
| **P2 — Degradation**        | 3D rendering glitch, shopper clipping, audio/a11y defect, slow large-library scaling | Confirm catalog-only fallback still works; schedule fix with focused Playwright test                                                               |
| **P3 — Polish**             | Visual/copy tweaks, non-blocking layout adjustments                                  | Batch into next planned release                                                                                                                    |

## Performance Budgets (Opt-In Diagnostics & Benchmarks)

- **Startup:** Demo store ready in `< 2.5s` on desktop (`< 4s` software WebGL).
- **Large libraries (`tests/benchmark.spec.ts`):** First aisle usable before import completes; bounded loaded aisles (`≤ 5` rooms in memory, `≤ 2` detailed cover-art rooms); adaptive pixel ratio scales cleanly down to `0.55` under sustained `< 32 FPS` walking.
- **Idle CPU/GPU:** Zero `requestAnimationFrame` loops when idle (shoppers hidden or dialog open or tab hidden or Catalog-only mode active).

## Regression Triage Checklist

1. Reproduce locally using simulated Plex routes (`tests/plex-mock.ts`) — never against a private account in CI.
2. Verify `npx prettier --check .`, `npm run build`, `npm run smoke`, and `npm test` (plus `AISLE_BROWSER=firefox npm test` and `AISLE_WEBKIT=1 npm test` in CI).
3. Ensure every bug fix adds a focused automated regression test that fails before the fix and passes after it.
