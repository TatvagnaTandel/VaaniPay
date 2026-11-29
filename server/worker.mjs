const tokenPath = '/api/wispr-token'
const tokenEndpoint = 'https://platform-api.wisprflow.ai/api/v1/dash/generate_access_token'
const lifetime = 600

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

export async function mintWisprToken(request) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405, { Allow: 'POST' })
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'origin' }, 403)
  if (request.body !== null) return json({ error: 'request' }, 400)

  const authorization = request.headers.get('Authorization') ?? ''
  if (!/^Bearer fl-[A-Za-z0-9._~-]{1,253}$/.test(authorization)) return json({ error: 'key' }, 400)

  try {
    const upstream = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: `vaanipay-${crypto.randomUUID()}`, duration_secs: lifetime }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (upstream.status === 401 || upstream.status === 403) return json({ error: 'key' }, 401)
    if (!upstream.ok) return json({ error: 'unavailable' }, 502)

    const { access_token, expires_in } = await upstream.json()
    if (typeof access_token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(access_token) || access_token.length > 4096 ||
      !Number.isInteger(expires_in) || expires_in <= 0 || expires_in > lifetime) return json({ error: 'unavailable' }, 502)

    return json({ access_token, expires_in })
  } catch {
    return json({ error: 'unavailable' }, 502)
  }
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === tokenPath) return mintWisprToken(request)
    return env.ASSETS.fetch(request)
  },
}
