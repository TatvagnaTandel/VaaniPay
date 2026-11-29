import { afterEach, expect, test, vi } from 'vitest'
import { createWisprProvider, wisprTokenExpiry } from './wispr'

const tokenWithExpiry = (exp: number) => `e30.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.c2ln`

afterEach(() => vi.unstubAllGlobals())

test('requires a future, short-lived client JWT and does not accept organization keys', () => {
  const now = Math.floor(Date.now() / 1000)

  expect(wisprTokenExpiry('fl-organization')).toBeNull()
  expect(wisprTokenExpiry(tokenWithExpiry(now - 1))).toBeNull()
  expect(wisprTokenExpiry(tokenWithExpiry(now + 86_400))).toBeNull()
  expect(wisprTokenExpiry(tokenWithExpiry(now + 600))).toBe((now + 600) * 1000)
})

function microphone() {
  const track = { stop: vi.fn(), addEventListener: vi.fn() }
  const stream = { getTracks: () => [track] }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } })
  return track
}

class TestContext {
  audioWorklet = { addModule: vi.fn(async () => {}) }
  createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() })
  resume = vi.fn(async () => {})
  close = vi.fn(async () => {})
}

class TestWorklet {
  static current?: TestWorklet
  port = { postMessage: vi.fn(), onmessage: null as ((event: { data: unknown }) => void) | null, close: vi.fn() }
  connect = vi.fn()
  disconnect = vi.fn()

  constructor() { TestWorklet.current = this }
  packet(data: unknown) { this.port.onmessage?.({ data }) }
}

class TestSocket {
  static current: TestSocket
  static OPEN = 1
  readyState = 1
  bufferedAmount = 0
  sent: Record<string, unknown>[] = []
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  close = vi.fn()

  constructor(readonly url: string) { TestSocket.current = this }
  send(payload: string) { this.sent.push(JSON.parse(payload)) }
  receive(payload: Record<string, unknown>) { this.onmessage?.({ data: JSON.stringify(payload) }) }
}

test('authenticates, streams fixed PCM packets and commits before delivering the final transcript', async () => {
  const track = microphone()
  vi.stubGlobal('WebSocket', TestSocket)
  vi.stubGlobal('AudioContext', TestContext)
  vi.stubGlobal('AudioWorkletNode', TestWorklet)
  const token = tokenWithExpiry(Math.floor(Date.now() / 1000) + 600)
  const events = { onTranscript: vi.fn(), onFinal: vi.fn(), onError: vi.fn() }
  const session = createWisprProvider(token)!.start('hinglish', events)

  const socket = TestSocket.current
  expect(socket.url).toBe(`wss://platform-api.wisprflow.ai/api/v1/dash/client_ws?client_key=Bearer%20${token}`)
  socket.onopen?.()
  expect(socket.sent).toEqual([{ type: 'auth', access_token: token, language: ['hi', 'en'] }])
  expect(TestWorklet.current).toBeUndefined()
  socket.receive({ status: 'auth' })
  await vi.waitFor(() => expect(TestWorklet.current).toBeDefined())

  const worklet = TestWorklet.current!
  worklet.packet(new Float32Array(1600).fill(0.5))
  expect(socket.sent[1]).toEqual({ type: 'append', position: 0, audio_packets: {
    packets: [expect.any(String)], volumes: [0.5], packet_duration: 0.1, audio_encoding: 'wav', byte_encoding: 'base64',
  } })
  socket.receive({ status: 'text', final: false, body: { text: 'Send ₹' } })
  expect(events.onTranscript).toHaveBeenCalledWith('Send ₹')

  session.finish()
  expect(track.stop).toHaveBeenCalledOnce()
  expect(worklet.port.postMessage).toHaveBeenCalledWith('flush')
  worklet.packet('flushed')
  expect(socket.sent[2]).toEqual({ type: 'commit', total_packets: 1 })
  socket.receive({ status: 'text', final: true, body: { text: 'Send ₹250 to Sharma Medical Store.' } })
  expect(events.onFinal).toHaveBeenCalledExactlyOnceWith('Send ₹250 to Sharma Medical Store.')
  expect(events.onError).not.toHaveBeenCalled()
  expect(socket.close).toHaveBeenCalledOnce()
})

test('cancellation stops a microphone permission request that resolves late', async () => {
  const track = microphone()
  vi.stubGlobal('WebSocket', TestSocket)
  vi.stubGlobal('AudioContext', TestContext)
  vi.stubGlobal('AudioWorkletNode', TestWorklet)
  const token = tokenWithExpiry(Math.floor(Date.now() / 1000) + 600)
  const events = { onTranscript: vi.fn(), onFinal: vi.fn(), onError: vi.fn() }
  const session = createWisprProvider(token)!.start('en', events)

  session.stop()

  await vi.waitFor(() => expect(track.stop).toHaveBeenCalledOnce())
  expect(TestSocket.current.close).toHaveBeenCalledOnce()
  expect(events.onError).not.toHaveBeenCalled()
  expect(events.onFinal).not.toHaveBeenCalled()
})
