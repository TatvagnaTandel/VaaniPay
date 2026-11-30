import { expect, it, vi } from 'vitest'
import { selectVoice, readAloud, startRecognition, type Recognition } from './speech'
import type { Language } from './parser'

const voice = (lang: string, name = '') => ({ lang, name }) as SpeechSynthesisVoice
const utterance = (text: string) => ({ text }) as SpeechSynthesisUtterance

it('selects a natural Indian voice and speaks the rupee amount in context', () => {
  const voices = [voice('en-US', 'Natural'), voice('en-IN', 'Basic'), voice('en-IN', 'Natural'), voice('gu-IN')]
  expect(selectVoice(voices, 'en')).toBe(voices[2])
  expect(selectVoice(voices, 'hi')).toBeUndefined()
  const synthesis = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => voices }
  readAloud(synthesis, utterance, 'en', 'Send ₹250 to Keshav.', false)
  expect(synthesis.speak.mock.calls[0][0]).toMatchObject({
    text: 'Send 250 rupees to Keshav.',
    lang: 'en-IN',
    rate: 0.95,
    voice: voices[2],
  })
})

it('does not speak a private amount', () => {
  const synthesis = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [voice('gu-IN')] }
  readAloud(synthesis, utterance, 'gu', 'Pay ₹250', true)
  expect(synthesis.speak).not.toHaveBeenCalled()
  readAloud(synthesis, utterance, 'gu', 'Pay ₹250', true, 'Review the amount on screen')
  expect(synthesis.speak.mock.calls[0][0].text).toBe('Review the amount on screen')
})

function fixture(language: Language = 'hi') {
  const recognition: Recognition = {
    lang: '', interimResults: false, continuous: true, onresult: null, onerror: null,
    onend: null, onspeechend: null, start: vi.fn(), stop: vi.fn(), abort: vi.fn(),
  }
  const callbacks = { onTranscript: vi.fn(), onFinal: vi.fn(), onError: vi.fn() }
  const session = startRecognition(recognition, language, callbacks)
  return { recognition, callbacks, session }
}

const result = (transcript: string, isFinal = false) => ({ isFinal, 0: { transcript } })

it('uses the Hindi recognition locale and an Indian English device voice for Roman Hinglish', () => {
  expect(fixture('hinglish').recognition.lang).toBe('hi-IN')
  const voices = [voice('hi-IN'), voice('en-IN')]
  expect(selectVoice(voices, 'hinglish')).toBe(voices[1])
})

it('publishes complete editable revisions, including retractions, and finalizes once', () => {
  const { recognition, callbacks } = fixture()
  expect(recognition.lang).toBe('hi-IN')
  expect(recognition.interimResults).toBe(true)
  recognition.onresult?.({ resultIndex: 0, results: [result('डेढ़ सौ रुपया', true), result('एक्स')] })
  recognition.onresult?.({ resultIndex: 1, results: [result('डेढ़ सौ रुपया', true)] })
  recognition.onresult?.({ resultIndex: 1, results: [result('डेढ़ सौ रुपया', true), result('XYZ को भेजना है', true)] })
  expect(callbacks.onTranscript.mock.calls).toEqual([
    ['डेढ़ सौ रुपया एक्स'], ['डेढ़ सौ रुपया'], ['डेढ़ सौ रुपया XYZ को भेजना है'],
  ])
  expect(recognition.stop).toHaveBeenCalledOnce()
  const end = recognition.onend
  end?.()
  end?.()
  expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('डेढ़ सौ रुपया XYZ को भेजना है')
})

it('requests a final on silence and leaves an interim-only result for manual editing', () => {
  vi.useFakeTimers()
  try {
    const { recognition, callbacks } = fixture()
    recognition.onresult?.({ resultIndex: 0, results: [result('Pay Keshav')] })
    vi.advanceTimersByTime(2500)
    expect(recognition.stop).toHaveBeenCalledOnce()
    recognition.onend?.()
    expect(callbacks.onTranscript).toHaveBeenCalledExactlyOnceWith('Pay Keshav')
    expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('')
  } finally {
    vi.useRealTimers()
  }
})

it('ignores trailing events after a cancellation and reports a separate provider failure', () => {
  const { recognition, callbacks, session } = fixture()
  const late = recognition.onresult
  session.stop()
  late?.({ resultIndex: 0, results: [result('Pay Keshav', true)] })
  expect(callbacks.onTranscript).not.toHaveBeenCalled()
  expect(callbacks.onFinal).not.toHaveBeenCalled()
  expect(recognition.abort).toHaveBeenCalledOnce()

  const denied = fixture()
  denied.recognition.onerror?.({ error: 'not-allowed' })
  expect(denied.callbacks.onError).toHaveBeenCalledExactlyOnceWith('not-allowed')
})
