import { once } from 'node:events'
import { request } from 'node:http'
import { createServer } from 'vite'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

let server
let origin

beforeAll(async () => {
  server = await createServer({
    optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, strictPort: true, watch: null, ws: false },
  })
  await server.listen()
  origin = `http://127.0.0.1:${server.httpServer.address().port}`
})

afterAll(async () => server?.close())

function mint(headers = { Origin: origin }, body) {
  return fetch(`${origin}/api/v1/keys`, { method: 'POST', headers, body })
}

function authorization(key) {
  return { Authorization: `Bearer ${key}` }
}

function revoke(key) {
  return fetch(`${origin}/api/v1/keys`, { method: 'DELETE', headers: authorization(key) })
}

function interpret(body, key, contentType = 'application/json') {
  return fetch(`${origin}/api/v1/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': contentType, ...(key && authorization(key)) },
    body,
  })
}

function startUpload(key) {
  let upload
  const started = once(server.httpServer, 'request')
  const status = new Promise((resolve, reject) => {
    upload = request(`${origin}/api/v1/interpret`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authorization(key) },
    }, response => {
      response.resume()
      resolve(response.statusCode)
    })
    upload.once('error', reject)
    upload.write('{"text":')
  })
  return { started, status, upload }
}

test('issues an opaque key only for an empty same-origin POST on a loopback host', async () => {
  expect((await mint({})).status).toBe(403)
  expect((await mint({ Origin: 'http://other.example' })).status).toBe(403)
  expect((await mint({ Host: 'other.example', Origin: 'http://other.example' })).status).toBe(403)
  expect((await mint({ Origin: origin }, '{}')).status).toBe(400)

  const before = Date.now()
  const response = await mint()
  expect(response.status).toBe(201)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const { key, expiresAt } = await response.json()
  expect(key).toMatch(/^vp_test_[A-Za-z0-9_-]{43}$/)
  expect(Date.parse(expiresAt)).toBeGreaterThanOrEqual(before + 3_600_000)
  expect(Date.parse(expiresAt)).toBeLessThanOrEqual(Date.now() + 3_600_000)
  expect((await revoke(key)).status).toBe(204)
})

test('requires a key to interpret text and returns a review-only intent', async () => {
  const english = JSON.stringify({ text: 'Send 120 to Mira' })
  expect((await interpret(english)).status).toBe(401)
  expect((await interpret(english, `vp_test_${'x'.repeat(43)}`)).status).toBe(401)

  const { key } = await (await mint()).json()
  const response = await interpret(english, key)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({
    mode: 'sandbox', requiresReview: true,
    intent: {
      action: 'send', recipientRef: 'mira', amount: 120, currency: 'INR', purpose: null,
      language: 'en', ambiguity: [], confidence: 0.95, recurring: false,
    },
  })
  const hindi = await interpret(JSON.stringify({ text: 'रवि को २०० भेजो', language: 'hi' }), key)
  expect((await hindi.json()).intent).toMatchObject({ action: 'send', amount: 200, language: 'hi' })
  expect((await revoke(key)).status).toBe(204)
  expect((await interpret(english, key)).status).toBe(401)
  expect((await revoke(key)).status).toBe(401)
})

test('rejects a key exactly at its expiration', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(10_000)
  try {
    const { key, expiresAt } = await (await mint()).json()
    clock.mockReturnValue(Date.parse(expiresAt))
    expect((await interpret(JSON.stringify({ text: 'balance' }), key)).status).toBe(401)
    expect((await revoke(key)).status).toBe(401)
  } finally {
    clock.mockRestore()
  }
})

test('limits input to JSON, supported fields, and a bounded body', async () => {
  const { key } = await (await mint()).json()
  expect((await interpret('{', key)).status).toBe(400)
  expect((await interpret(JSON.stringify({ text: 'balance' }), key, 'text/plain')).status).toBe(415)
  expect((await interpret(JSON.stringify({ text: ' ', language: 'en' }), key)).status).toBe(400)
  expect((await interpret(JSON.stringify({ text: 'balance', language: 'fr' }), key)).status).toBe(400)
  expect((await interpret(JSON.stringify({ text: 'balance', wallet: 'example' }), key)).status).toBe(400)
  expect((await interpret(JSON.stringify({ text: 'x'.repeat(1025) }), key)).status).toBe(400)
  expect((await interpret(JSON.stringify({ text: 'x'.repeat(8192) }), key)).status).toBe(413)
  const { started, status, upload } = startUpload(key)
  await started
  upload.end(JSON.stringify('x'.repeat(8192)) + '}')
  expect(await status).toBe(413)
  expect((await revoke(key)).status).toBe(204)
})

test('invalidates an interpretation that is still uploading when its key is revoked', async () => {
  const { key } = await (await mint()).json()
  const { started, status, upload } = startUpload(key)
  await started
  expect((await revoke(key)).status).toBe(204)
  upload.end('"balance"}')
  expect(await status).toBe(401)
})

test('times out an unfinished request body', async () => {
  const { key } = await (await mint()).json()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const { started, status, upload } = startUpload(key)
  try {
    await started
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await status).toBe(408)
  } finally {
    upload.destroy()
    vi.useRealTimers()
  }
  expect((await revoke(key)).status).toBe(204)
})

test('bounds active keys and admits new keys after revocation', async () => {
  const responses = await Promise.all(Array.from({ length: 32 }, () => mint()))
  expect(responses.every(response => response.status === 201)).toBe(true)
  const keys = await Promise.all(responses.map(async response => (await response.json()).key))
  expect(new Set(keys).size).toBe(32)
  expect((await mint()).status).toBe(429)
  expect((await revoke(keys.pop())).status).toBe(204)
  const response = await mint()
  expect(response.status).toBe(201)
  keys.push((await response.json()).key)
  await Promise.all(keys.map(revoke))
})
