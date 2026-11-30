import { createHash, randomBytes } from 'node:crypto'
import { parseIntent } from '../src/core/parser.ts'

const keyPath = '/api/v1/keys'
const interpretPath = '/api/v1/interpret'
const lifetime = 3_600_000
const maxKeys = 32
const maxBody = 8192
const maxText = 1024
const bodyTimeout = 5_000
const loopbackHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/i
const loopbackAddress = /^(?:::1|(?:::ffff:)?127\.\d+\.\d+\.\d+)$/i
const languages = new Set(['en', 'hi', 'gu', 'hinglish'])

function digest(key) {
  return createHash('sha256').update(key).digest('hex')
}

function send(res, status, body, headers) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    ...(body && { 'Content-Type': 'application/json' }),
    ...headers,
  })
  res.end(body && JSON.stringify(body))
}

async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > maxBody) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

export function integrationApi(server) {
  // shortcut: keys expire on restart and belong to one process, keep this in memory for the local sandbox.
  const keys = new Map()

  function isActive(id) {
    return (keys.get(id) ?? 0) > Date.now()
  }

  server.middlewares.use(async (req, res, next) => {
    const path = req.url?.split('?')[0]
    if (path !== keyPath && path !== interpretPath) return next()

    const host = req.headers.host ?? ''
    const { localAddress, remoteAddress, encrypted } = req.socket
    if (!loopbackHost.test(host) || (loopbackAddress.test(localAddress) && !loopbackAddress.test(remoteAddress))) {
      return send(res, 403, { error: 'local_only' })
    }

    const keyRoute = path === keyPath
    if (req.method !== 'POST' && !(keyRoute && req.method === 'DELETE')) {
      return send(res, 405, { error: 'method_not_allowed' }, { Allow: keyRoute ? 'POST, DELETE' : 'POST' })
    }

    const length = Number(req.headers['content-length'] ?? 0)
    const hasBody = length > 0 || Boolean(req.headers['transfer-encoding'])
    if (keyRoute && req.method === 'POST') {
      const url = `${encrypted ? 'https' : 'http'}://${host}`
      if (!URL.canParse(url) || req.headers.origin !== new URL(url).origin) {
        return send(res, 403, { error: 'origin_required' })
      }
      if (hasBody) return send(res, 400, { error: 'empty_body_required' })

      const now = Date.now()
      for (const [id, expiration] of keys) {
        if (expiration <= now) keys.delete(id)
      }
      if (keys.size >= maxKeys) return send(res, 429, { error: 'key_limit' })
      const key = `vp_test_${randomBytes(32).toString('base64url')}`
      const expiration = now + lifetime
      keys.set(digest(key), expiration)
      return send(res, 201, { key, expiresAt: new Date(expiration).toISOString() })
    }

    const token = /^Bearer (vp_test_[A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '')?.[1]
    const id = token && digest(token)
    if (!isActive(id)) return send(res, 401, { error: 'invalid_key' }, { 'WWW-Authenticate': 'Bearer' })

    if (keyRoute) {
      if (hasBody) return send(res, 400, { error: 'empty_body_required' })
      keys.delete(id)
      return send(res, 204)
    }

    if (length > maxBody) return send(res, 413, { error: 'body_too_large' }, { Connection: 'close' })
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(res, 415, { error: 'json_required' })
    }

    let timer
    let input
    try {
      const timeout = new Promise(resolve => { timer = setTimeout(resolve, bodyTimeout) })
      const body = await Promise.race([readBody(req), timeout])
      if (body === undefined) return send(res, 408, { error: 'request_timeout' }, { Connection: 'close' })
      if (body === null) return send(res, 413, { error: 'body_too_large' }, { Connection: 'close' })
      input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
    } catch {
      return send(res, 400, { error: 'invalid_json' })
    } finally {
      clearTimeout(timer)
    }

    if (!isActive(id)) return send(res, 401, { error: 'invalid_key' }, { 'WWW-Authenticate': 'Bearer' })
    const { text, language = 'en' } = input ?? {}
    if (typeof text !== 'string' || !text.trim() || text.length > maxText || !languages.has(language) ||
      Object.keys(input).some(field => field !== 'text' && field !== 'language')) {
      return send(res, 400, { error: 'invalid_input' })
    }

    return send(res, 200, { mode: 'sandbox', requiresReview: true, intent: parseIntent(text, language) })
  })
}
