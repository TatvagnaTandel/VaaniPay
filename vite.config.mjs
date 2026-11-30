import { createReadStream } from 'node:fs'
import { defineConfig } from 'vite'
import { integrationApi } from './server/integration.mjs'

function wisprApi(server) {
  server.middlewares.use(async (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/wispr-token') return next()
    try {
      const { mintWisprToken } = await import('./server/worker.mjs')
      const method = req.method || 'GET'
      const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding'])
      const scheme = req.socket.encrypted ? 'https://' : 'http://'
      const request = new Request(scheme + req.headers.host + '/api/wispr-token', {
        method, headers: req.headers,
        ...(hasBody && !['GET', 'HEAD'].includes(method) ? { body: req, duplex: 'half' } : {}),
      })
      const reply = await mintWisprToken(request)
      res.writeHead(reply.status, Object.fromEntries(reply.headers))
      res.end(await reply.text())
    } catch {
      res.writeHead(503, { 'Cache-Control': 'no-store' })
      res.end()
    }
  })
}
function compactAssets(server) {
  server.middlewares.use((req, res, next) => {
    const path = req.url?.split('?')[0]
    if (!/^\/voices\/compact\/(?:[a-z0-9-]+\/)*[a-z0-9.-]+\.gz$/i.test(path ?? '') ||
        (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    // Compact decompresses the file itself. Vite's static handler treats .gz as a transfer encoding.
    const stream = createReadStream(new URL('./public' + path, import.meta.url))
    stream.once('error', next)
    stream.once('open', () => {
      res.setHeader('Content-Type', 'application/gzip')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      if (req.method === 'HEAD') {
        stream.destroy()
        res.end()
      } else stream.pipe(res)
    })
  })
}

export default defineConfig({
  build: { outDir: '.web-build' },
  plugins: [
    { name: 'integration-api', configureServer: integrationApi, configurePreviewServer: integrationApi },
    { name: 'wispr-api', configureServer: wisprApi, configurePreviewServer: wisprApi },
    { name: 'compact-assets', configureServer: compactAssets, configurePreviewServer: compactAssets },
  ],
})
