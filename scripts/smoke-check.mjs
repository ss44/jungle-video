import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

function fail(message) {
  console.error('SMOKE CHECK FAILED:', message)
  process.exit(1)
}

// 1. Verify built singlefile HTML exists and is self-contained.
const htmlPath = resolve('dist/index.html')
if (!existsSync(htmlPath)) fail('dist/index.html is missing. Run npm run build first.')
const html = readFileSync(htmlPath, 'utf8')
if (
  !html.includes('<canvas') ||
  !html.includes('<title>Jungle Video | A 3D Video Store for Plex</title>')
) {
  fail('dist/index.html appears incomplete or corrupted.')
}
if (/on(?:click|load|error|mouseover)\s*=/i.test(html.replace(/<script[\s\S]*?<\/script>/gi, ''))) {
  fail('Inline event handler detected in built HTML.')
}

// 2. Verify dist/_headers contains strict SHA-256 CSP without unsafe-inline.
const headersPath = resolve('dist/_headers')
if (!existsSync(headersPath)) fail('dist/_headers is missing.')
const headers = readFileSync(headersPath, 'utf8')
const cspMatch = /Content-Security-Policy:\s*(.+)/.exec(headers)
if (!cspMatch?.[1]) fail('Content-Security-Policy header missing from dist/_headers.')
const csp = cspMatch[1].trim()
if (csp.includes('unsafe-inline') || csp.includes('unsafe-eval')) {
  fail('CSP contains unsafe-inline or unsafe-eval.')
}
if (!csp.includes("frame-ancestors 'none'") || !csp.includes("object-src 'none'")) {
  fail('CSP missing frame-ancestors or object-src hardening.')
}
if (!csp.includes('sha256-')) fail('CSP missing SHA-256 hashes for inline singlefile assets.')

// 3. Verify netlify.toml security headers.
const netlifyToml = readFileSync(resolve('netlify.toml'), 'utf8')
for (const required of [
  'X-Frame-Options',
  'X-Content-Type-Options',
  'Referrer-Policy',
  'Strict-Transport-Security',
]) {
  if (!netlifyToml.includes(required)) fail(`netlify.toml missing ${required}.`)
}

// 4. Verify dist/discovery.json is valid and non-empty.
const discoveryPath = resolve('dist/discovery.json')
if (!existsSync(discoveryPath)) fail('dist/discovery.json is missing.')
const discovery = JSON.parse(readFileSync(discoveryPath, 'utf8'))
if (
  !Array.isArray(discovery.trending) ||
  !discovery.trending.length ||
  !Array.isArray(discovery.popularMovies) ||
  !discovery.popularMovies.length
) {
  fail('dist/discovery.json is missing required trending or popularMovies entries.')
}

// 5. Verify no leaked tokens or secrets in built output.
if (/X-Plex-Token=\w+|authToken["']?\s*[:=]\s*["'][A-Za-z0-9_-]{12,}/i.test(html)) {
  fail('Suspicious credential-like literal detected in dist/index.html.')
}

const sha256 = createHash('sha256').update(html).digest('hex')
console.log(`SMOKE CHECK PASSED`)
console.log(`  dist/index.html sha256: ${sha256}`)
console.log(`  dist/index.html bytes:  ${Buffer.byteLength(html)}`)
console.log(
  `  discovery snapshot:     ${discovery.trending.length} trending, ${discovery.comingSoon?.length ?? 0} coming soon, ${discovery.popularMovies.length} popular movies`,
)
