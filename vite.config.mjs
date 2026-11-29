import { defineConfig } from 'vite'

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
export default defineConfig({
  build: { outDir: '.web-build' },
  plugins: [{ name: 'wispr-api', configureServer: wisprApi, configurePreviewServer: wisprApi }],
})
