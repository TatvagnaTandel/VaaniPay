import type { Language } from './parser'

export const recognitionLocales: Record<Language, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN', hinglish: 'hi-IN' }

export function selectVoice(voices: readonly SpeechSynthesisVoice[], language: Language): SpeechSynthesisVoice | undefined {
  const locale = (language === 'hinglish' ? 'en-IN' : recognitionLocales[language]).toLowerCase()
  const baseLanguage = locale.split('-')[0]
  const matching = voices.filter(voice => voice.lang.toLowerCase().split('-')[0] === baseLanguage)
  const regional = matching.filter(voice => voice.lang.toLowerCase() === locale)
  const available = regional.length ? regional : matching
  return available.find(voice => /\b(natural|neural|enhanced|premium)\b/i.test(voice.name)) ??
    available.find(voice => voice.default) ?? available[0]
}

export function readAloud(
  synthesis: Pick<SpeechSynthesis, 'cancel' | 'speak' | 'getVoices'>,
  createUtterance: (text: string) => SpeechSynthesisUtterance,
  language: Language,
  text: string,
  privateMode: boolean,
  privateText?: string,
  onError?: (event: SpeechSynthesisErrorEvent) => void,
): boolean {
  const spokenText = privateMode ? privateText : text
  if (!spokenText?.trim()) return false
  const voice = selectVoice(synthesis.getVoices(), language)
  if (!voice) return false
  const currencyWord = { en: 'rupees', hi: 'रुपये', gu: 'રૂપિયા', hinglish: 'rupees' }[language]
  const utterance = createUtterance(spokenText.replace(/₹\s*([\p{Nd}]+(?:,[\p{Nd}]+)*(?:\.[\p{Nd}]+)?)/gu, `$1 ${currencyWord}`))
  utterance.lang = voice.lang
  utterance.voice = voice
  utterance.rate = 0.95
  if (onError) utterance.onerror = onError
  synthesis.cancel()
  synthesis.speak(utterance)
  return true
}

interface RecognitionResult {
  isFinal: boolean
  [index: number]: { transcript: string }
}

export interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  onspeechend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

export interface DictationSession {
  finish: () => void
  stop: () => void
}

interface DictationCallbacks {
  onTranscript: (transcript: string) => void
  onFinal: (transcript: string) => void
  onError: (error: string) => void
}

export interface DictationProvider {
  start: (language: Language, callbacks: DictationCallbacks) => DictationSession
}

export function startRecognition(
  recognition: Recognition,
  language: Language,
  { onTranscript, onFinal, onError }: DictationCallbacks,
): DictationSession {
  let timer: ReturnType<typeof setTimeout>
  let latest = ''
  let final = false
  let finishing = false
  let closed = false

  function close(abort = false) {
    if (closed) return false
    closed = true
    clearTimeout(timer)
    recognition.onresult = recognition.onerror = recognition.onend = recognition.onspeechend = null
    if (abort) {
      try { recognition.abort() } catch { /* The browser can end before abort reaches it. */ }
    }
    return true
  }

  function settle(abort = false) {
    if (!close(abort)) return
    if (latest) onFinal(final ? latest : '')
    else onError('no-speech')
  }

  function finish() {
    if (closed || finishing) return
    finishing = true
    clearTimeout(timer)
    timer = setTimeout(() => settle(true), 1200)
    try { recognition.stop() } catch { settle(true) }
  }

  recognition.lang = recognitionLocales[language]
  recognition.continuous = false
  recognition.interimResults = true
  recognition.onresult = ({ resultIndex, results }) => {
    if (closed) return
    const parts: string[] = []
    final = results.length > 0
    for (let index = 0; index < results.length; index++) {
      const result = results[index]
      final &&= result.isFinal
      if (result[0]?.transcript.trim()) parts.push(result[0].transcript.trim())
    }
    const transcript = parts.join(' ')
    if (transcript !== latest) {
      latest = transcript
      onTranscript(latest)
    }
    if (latest && final && resultIndex < results.length) finish()
    else if (!closed && !finishing) {
      clearTimeout(timer)
      timer = setTimeout(finish, 2000)
    }
  }
  recognition.onspeechend = finish
  recognition.onerror = event => {
    if (close(true)) onError(event.error)
  }
  recognition.onend = () => settle()
  timer = setTimeout(finish, 10_000)
  try { recognition.start() } catch (error) {
    close(true)
    throw error
  }
  return { finish, stop: () => { close(true) } }
}
