import { afterEach, expect, test, vi } from 'vitest'
import worker, { mintWisprToken } from '../../server/worker.mjs'

const url = 'https://demo.example/api/wispr-token'
const headers = { Origin: 'https://demo.example', Authorization: 'Bearer fl-example' }

afterEach(() => vi.unstubAllGlobals())

test('mints with the caller’s key at the official endpoint without caching', async () => {
  const fetch = vi.fn(async () => Response.json({ access_token: 'test.token.value', expires_in: 600 }))
  vi.stubGlobal('fetch', fetch)

  const response = await mintWisprToken(new Request(url, { method: 'POST', headers }))

  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ access_token: 'test.token.value', expires_in: 600 })
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch.mock.calls[0][0]).toBe('https://platform-api.wisprflow.ai/api/v1/dash/generate_access_token')
  const options = fetch.mock.calls[0][1]
  expect(options.headers.Authorization).toBe('Bearer fl-example')
  expect(options.redirect).toBe('error')
  expect(JSON.parse(options.body)).toEqual({ client_id: expect.stringMatching(/^vaanipay-/), duration_secs: 600 })
})

test('rejects cross-origin requests and request bodies before fetching upstream', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const crossOrigin = new Request(url, { method: 'POST', headers: { ...headers, Origin: 'https://demo.example.evil' } })
  const withBody = new Request(url, { method: 'POST', headers, body: 'unexpected' })

  expect((await mintWisprToken(crossOrigin)).status).toBe(403)
  expect((await mintWisprToken(withBody)).status).toBe(400)
  expect((await mintWisprToken(new Request(url))).status).toBe(405)
  expect(fetch).not.toHaveBeenCalled()
})

test('sanitizes upstream errors and delegates unrelated requests to static assets', async () => {
  vi.stubGlobal('fetch', async () => new Response('fl-example should not be returned', { status: 401 }))
  const response = await mintWisprToken(new Request(url, { method: 'POST', headers }))
  expect(response.status).toBe(401)
  expect(await response.text()).not.toContain('fl-example')

  const assets = { fetch: vi.fn(async () => new Response('static file')) }
  const page = new Request('https://demo.example/')
  expect(await (await worker.fetch(page, { ASSETS: assets })).text()).toBe('static file')
  expect(assets.fetch).toHaveBeenCalledWith(page)
})
