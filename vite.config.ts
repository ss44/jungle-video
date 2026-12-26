import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import verify from './netlify/functions/plex-identity.mjs'

function identityEndpoint(server: ViteDevServer | PreviewServer) {
  server.middlewares.use('/.netlify/functions/plex-identity', async (req, res, next) => {
    if (req.url && req.url !== '/' && req.url !== '') {
      next()
      return
    }
    try {
      const host = req.headers.host || 'localhost'
      const url = `http://${host}/.netlify/functions/plex-identity`
      const result = await verify(
        new Request(url, {
          method: req.method,
          headers: req.headers as HeadersInit,
          ...(req.method === 'POST' && { body: req, duplex: 'half' }),
        }),
      )
      res.writeHead(result.status, { 'Cache-Control': 'no-store' }).end()
    } catch {
      if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' }).end()
    }
  })
}

function netlifyCspHeaders(): Plugin {
  const hash = (content: string) =>
    `'sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}'`
  return {
    name: 'netlify-csp-headers',
    apply: 'build',
    closeBundle() {
      const htmlPath = resolve('dist/index.html')
      let html: string
      try {
        html = readFileSync(htmlPath, 'utf8')
      } catch {
        return
      }
      const scriptHashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
        .map((m) => m[1])
        .filter((s) => s.length > 0)
        .map(hash)
      const styleHashes = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
        .map((m) => m[1])
        .filter((s) => s.length > 0)
        .map(hash)
      const csp = [
        "default-src 'self'",
        `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
        `style-src 'self' ${styleHashes.join(' ')}`.trim(),
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' https:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join('; ')
      writeFileSync(resolve('dist/_headers'), `/*\n  Content-Security-Policy: ${csp}\n`, 'utf8')
    },
  }
}

// One portable build, including the store's artwork and fonts.
export default defineConfig({
  plugins: [
    viteSingleFile(),
    netlifyCspHeaders(),
    {
      name: 'plex-identity',
      configureServer: identityEndpoint,
      configurePreviewServer: identityEndpoint,
    },
  ],
})
