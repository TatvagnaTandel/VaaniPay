import type { Language } from './parser'

const endpoint = 'wss://platform-api.wisprflow.ai/api/v1/dash/client_ws'
const sampleRate = 16000
const packetDuration = 0.1

interface WisprEvents {
  onTranscript: (text: string) => void
  onFinal: (text: string) => void
  onError: (error: string) => void
}

interface WisprSession {
  finish: () => void
  stop: () => void
}

export interface WisprProvider {
  start: (language: Language, events: WisprEvents) => WisprSession
}

export function wisprTokenExpiry(token: string) {
  if (token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const exp = JSON.parse(atob(payload))?.exp
    const expiresAt = exp * 1000
    const now = Date.now()
    return Number.isSafeInteger(exp) && expiresAt > now && expiresAt <= now + 3_600_000 ? expiresAt : null
  } catch {
    return null
  }
}

function encodePacket(samples: Float32Array) {
  const bytes = new Uint8Array(samples.length * 2)
  const pcm = new DataView(bytes.buffer)
  let energy = 0

  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]))
    pcm.setInt16(i * 2, sample * (sample < 0 ? 32768 : 32767), true)
    energy += sample * sample
  }

  return { audio: btoa(String.fromCharCode(...bytes)), volume: Math.sqrt(energy / samples.length) }
}

function runWispr(token: string, language: Language, events: WisprEvents): WisprSession {
  let socket: WebSocket | undefined
  let audio: AudioContext | undefined
  let stream: MediaStream | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let worklet: AudioWorkletNode | undefined
  let timer: ReturnType<typeof setTimeout>
  let quietTimer: ReturnType<typeof setTimeout>
  let phase: 'opening' | 'recording' | 'flushing' | 'committed' | 'closed' = 'opening'
  let audioReady = false
  let authorized = false
  let packets = 0

  function releaseMic() {
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
  }

  function stop() {
    if (phase === 'closed') return
    phase = 'closed'
    clearTimeout(timer)
    clearTimeout(quietTimer)
    releaseMic()
    source?.disconnect()
    worklet?.disconnect()
    worklet?.port.close()
    void audio?.close().catch(() => {})
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null
      socket.close()
    }
  }

  function fail(reason = 'wispr-unavailable') {
    if (phase === 'closed') return
    stop()
    events.onError(reason)
  }

  function waitFor(callback: () => void, delay: number) {
    clearTimeout(timer)
    timer = setTimeout(callback, delay)
  }

  function send(message: object) {
    try {
      if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 512_000) throw new Error()
      socket.send(JSON.stringify(message))
    } catch {
      fail()
    }
  }

  function commit() {
    if (phase !== 'flushing') return
    if (!packets) return fail('no-speech')
    phase = 'committed'
    waitFor(fail, 12_000)
    send({ type: 'commit', total_packets: packets })
  }

  function finish() {
    if (phase === 'opening') return fail('no-speech')
    if (phase !== 'recording' || !worklet) return
    phase = 'flushing'
    clearTimeout(quietTimer)
    releaseMic()
    waitFor(commit, 1000)
    worklet.port.postMessage('flush')
  }

  function record() {
    if (phase !== 'opening' || !audioReady || !authorized || !stream || !audio) return
    try {
      source = audio.createMediaStreamSource(stream)
      worklet = new AudioWorkletNode(audio, 'wispr-audio', { channelCount: 1, channelCountMode: 'explicit' })
      worklet.port.onmessage = ({ data }) => {
        if (data === 'flushed') return commit()
        if ((phase !== 'recording' && phase !== 'flushing') || !(data instanceof Float32Array)) return

        const { audio, volume } = encodePacket(data)
        // shortcut: a fixed volume threshold can miss very quiet speech, use adaptive voice detection if hardware tests warrant it.
        if (phase === 'recording' && volume > 0.008) {
          clearTimeout(quietTimer)
          quietTimer = setTimeout(finish, 1600)
        }

        // Flow’s streaming sample sends raw PCM packets under the wav encoding label.
        send({ type: 'append', position: packets++, audio_packets: {
          packets: [audio], volumes: [volume], packet_duration: packetDuration, audio_encoding: 'wav', byte_encoding: 'base64',
        } })
      }
      phase = 'recording'
      quietTimer = setTimeout(() => fail('no-speech'), 6000)
      waitFor(finish, 30_000)
      source.connect(worklet)
      worklet.connect(audio.destination)
    } catch {
      fail()
    }
  }

  try {
    if (!wisprTokenExpiry(token)) {
      queueMicrotask(() => fail('wispr-expired'))
      return { finish, stop }
    }

    waitFor(fail, 12_000)
    socket = new WebSocket(`${endpoint}?client_key=${encodeURIComponent(`Bearer ${token}`)}`)
    socket.onopen = () => send({ type: 'auth', access_token: token, language: language === 'hinglish' ? ['hi', 'en'] : [language] })
    socket.onerror = socket.onclose = () => fail()
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string' || phase === 'closed') return
      let response
      try { response = JSON.parse(data) } catch { return fail() }

      if (response?.status === 'auth') {
        authorized = true
        record()
      } else if (response?.status === 'error') {
        fail()
      } else if (response?.status === 'text') {
        const text = typeof response.body?.text === 'string' ? response.body.text.trim() : ''
        if (response.final === true && phase === 'committed') {
          if (!text) return fail('no-speech')
          stop()
          events.onFinal(text)
        } else if (response.final === false && text && (phase === 'recording' || phase === 'committed')) {
          events.onTranscript(text)
        }
      }
    }

    audio = new AudioContext({ sampleRate })
    const microphone = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } }).then(media => {
      if (phase === 'closed' || phase === 'flushing' || phase === 'committed') {
        media.getTracks().forEach(track => track.stop())
        return
      }
      stream = media
      stream.getTracks().forEach(track => track.addEventListener('ended', () => fail(), { once: true }))
    })
    const initializeAudio = audio.audioWorklet.addModule(new URL('./wispr-audio.js?no-inline', import.meta.url).href)
    void Promise.all([microphone, initializeAudio, audio.resume()]).then(() => {
      audioReady = true
      record()
    }).catch(error => fail(error?.name === 'NotAllowedError' ? 'not-allowed' : 'wispr-unavailable'))
  } catch {
    queueMicrotask(() => fail())
  }

  return { finish, stop }
}

export function supportsWisprDictation() {
  return typeof WebSocket === 'function' && typeof AudioContext === 'function' &&
    typeof AudioWorkletNode === 'function' && typeof globalThis.navigator?.mediaDevices?.getUserMedia === 'function'
}

export function createWisprProvider(token: string): WisprProvider | undefined {
  if (!supportsWisprDictation() || !wisprTokenExpiry(token)) return
  return { start: (language, events) => runWispr(token, language, events) }
}
