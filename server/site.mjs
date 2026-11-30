import assets from 'virtual:site-assets'
import { mintWisprToken } from './worker.mjs'

export default {
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (path === '/api/wispr-token') return mintWisprToken(request)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    const asset = assets[path === '/' ? '/index.html' : path]
    if (!asset) return new Response('Page not found', { status: 404 })
    const [type, base64] = asset
    const headers = {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path.startsWith('/voices/compact/') ? 'public, max-age=86400' : 'no-cache',
    }
    const bytes = request.method === 'HEAD' ? null : Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    return new Response(bytes, { headers })
  },
}
