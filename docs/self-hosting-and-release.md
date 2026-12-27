# Self-Hosting, Staged Releases & Rollback Runbook

## Self-Hosting Options

Jungle Video is a static web application with one optional serverless identity helper. No database, backend accounts, or Plex API secrets are required.

### Option 1: Portable single-file HTML (offline / LAN / any static host)

```sh
npm ci
npm run build
npm run smoke
```

Serve the files in `dist/` and configure your web server with the headers from `netlify.toml` and the generated `Content-Security-Policy` in `dist/_headers`. The canonical URL, sharing metadata, `robots.txt`, and sitemap point to the public Jungle Video site. Update those URLs if you want search engines to index your deployment separately.

- Use **HTTPS** or **http://localhost** so Plex sign-in redirects and Web Crypto work cleanly.
- If you host only static files without the identity helper, servers that block anonymous browser CORS on `/identity` can still be reached via Plex Relay or local HTTPS.

### Option 2: Netlify (recommended full deployment)

- **Build command:** `npm run build && npm run smoke`
- **Publish directory:** `dist`
- **Functions directory:** `netlify/functions` (default; enables `/.netlify/functions/plex-identity`)

### Option 3: Static host (nginx / Caddy) + Vite preview

```sh
npm ci
npm run build
npm run preview -- --host 0.0.0.0 --port 4173
```

`vite preview` serves both the built single-file bundle and the exact-path `/.netlify/functions/plex-identity` helper. Place behind a TLS-terminating reverse proxy (e.g., Caddy or nginx) and forward the headers from `netlify.toml` + `dist/_headers`.

## Staged Release Workflow (`.github/workflows/release.yml`)

1. **Trigger a staging build:** Run **Staged release and rollback** via GitHub Actions (`stage: staging`) or push a `vX.Y.Z` tag.
2. **Automated build, smoke check & tests (`build-and-verify`):**
   - Clean checkout, `npm ci`, `npm run build`, `npm run smoke`, and full Chromium Playwright suite (zero Plex credentials required).
   - Generates `dist/release-manifest.json`, `dist/SHA256SUMS.txt`, and `jungle-video-<version>.tar.gz`.
3. **Staging verification (`staging-gate`):** Downloads the release artifact, verifies every SHA-256 checksum, and runs in the GitHub `staging` environment.
4. **Production approval (`production-release`):** Protected by the GitHub `production` environment approval gate. Once approved, verifies checksums again and publishes the versioned GitHub Release bundle with checksums.

## Versioned Rollback Procedure

To roll back a broken deployment without needing any Plex credentials:

1. Open **Actions → Staged release and rollback → Run workflow**.
2. Set **`ref`** to the last known-good version tag (for example, `v0.1.0`) or commit SHA.
3. Choose **`stage: production`** (or `staging` first to verify).
4. The workflow checks out the pinned tag, runs `npm run build`, `npm run smoke`, and Playwright tests, verifies SHA-256 checksums, and produces a verified rollback artifact for redeployment (or redeploy the prior Netlify deploy directly from the Netlify deploys history).
