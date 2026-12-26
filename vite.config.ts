import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import verify from './netlify/functions/plex-identity.mjs'

function identityEndpoint(server: ViteDevServer | PreviewServer) {
  server.middlewares.use('/.netlify/functions/plex-identity', async (req, res) => {
    const url = 'http://localhost/.netlify/functions/plex-identity'
    const result = await verify(
      new Request(url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        ...(req.method === 'POST' && { body: req, duplex: 'half' }),
      }),
    )
    res.writeHead(result.status, { 'Cache-Control': 'no-store' }).end()
  })
}

// One portable build, including the store's artwork and fonts.
export default defineConfig({
  plugins: [
    viteSingleFile(),
    {
      name: 'plex-identity',
      configureServer: identityEndpoint,
      configurePreviewServer: identityEndpoint,
    },
  ],
})
