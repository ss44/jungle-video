# Security, Privacy, Dependency & Branding Review (Phase 6)

## 1. Browser Security Headers & CSP

- **Static headers (`netlify.toml`):** Enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- **Strict SHA-256 CSP (`vite.config.ts` → `dist/_headers`):** Computed at build time over inlined single-file `<script>` and `<style>` blocks with zero `'unsafe-inline'`, zero `'unsafe-eval'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, and `frame-ancestors 'none'`. Verified on every build by `npm run smoke` and `tests/security-and-bugs.spec.ts`.

## 2. Authorization Boundaries & Network Controls

- **Header-only persistent credentials:** Plex account (`authToken`) and server (`accessToken`) tokens travel exclusively in `X-Plex-Token` request headers. Companion `playMedia` commands use only short-lived `transient-*` tokens issued per request and never fall back to persistent credentials.
- **Explicit local-network consent & SSRF protection:** Non-public hostnames and IPv4/IPv6 ranges (including RFC1918, loopback, link-local, CGNAT `100.64.0.0/10`, multicast/reserved, IPv6 ULA, IPv4-mapped IPv6, and `.plex.direct` labels) are classified via `ipaddr.js` in `localHost()`. Authenticated requests never go to unverified origins or arbitrary metadata URLs; poster paths strictly match `/^\/library\/metadata\/\d+\/thumb(?:\/\d+)?$/`.
- **Identity helper (`netlify/functions/plex-identity.mjs`):** Accepts only same-origin `POST` requests with a hard streaming byte cap (413), per-IP rate limiting, DNS timeout, public IPv4 unicast verification, `redirect: 'error'`, and returns status codes only (`204`/`409`/`502`) without ever receiving Plex tokens or forwarding response bodies.
- **Profile isolation:** Switching Plex Home profiles clears in-memory state, aborts in-flight imports/artwork requests, clears cached catalogs, and scopes persistence by `(accountId, serverId)`. Restricted profiles pause session persistence automatically.

## 3. Third-Party Dependencies

Runtime dependencies are minimal and audited (`npm audit` = 0 vulnerabilities):

- `three` — WebGL 2 3D store rendering
- `ipaddr.js` — Strict IPv4/IPv6 address classification
- `lucide` — Tree-shaken SVG icon primitives (`createElement` only, no `innerHTML`)
- `@fontsource/anton`, `@fontsource/barlow`, `@fontsource/yellowtail` — Self-hosted offline fonts (zero third-party font CDNs)

## 4. Artwork Use & Plex Branding Compliance

- **Demo & procedural assets:** The bundled 12-title offline demo uses original fictional titles, original cover atlases, original procedural Web Audio synthesis, and original 3D shopper costumes.
- **User-owned Plex artwork:** Posters for connected Plex libraries are fetched directly by the visitor’s own browser from their authenticated Plex server and never proxied, cached server-side, or redistributed.
- **Discovery snapshot (`public/discovery.json`):** Stores only basic public metadata and external IDs refreshed from open lists without bundling third-party API secrets.
- **Plex trademark notice:** Jungle Video uses plain descriptive text (“Sign in with Plex”, “Open in Plex Web”) rather than imitating official Plex logos, and displays an explicit independence notice in Settings and docs: _Jungle Video is an independent project and is not affiliated with or endorsed by Plex, Inc._
