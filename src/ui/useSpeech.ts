import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Language } from '../core/parser'
import {
  readAloud, selectVoice, recognitionLocales, startRecognition, type DictationProvider, type DictationSession, type Recognition,
} from '../core/speech'
import { CompactNarrator, compactVoice } from '../core/compact'
import { local } from './copy'

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

interface SpeechOptions {
  language: Language
  privateMode: boolean
  onTranscript: (transcript: string) => void
  onFinal: (transcript: string) => void
  wisprProvider?: DictationProvider
}

export function useSpeech({ language, privateMode, onTranscript, onFinal, wisprProvider }: SpeechOptions) {
  const browser: SpeechWindow | undefined = typeof window === 'undefined' ? undefined : window
  const RecognitionClass = browser?.SpeechRecognition ?? browser?.webkitSpeechRecognition
  const synthesis = browser?.speechSynthesis
  const narrator = useRef<CompactNarrator | null>(null)
  const neuralVoice = compactVoice(language)
  const active = useRef<{ session?: DictationSession } | null>(null)
  const callbacks = useRef({ onTranscript, onFinal })
  const [listening, setListening] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [missingLocales, setMissingLocales] = useState<string[]>([])
  const [recognitionError, setRecognitionError] = useState('')
  const [speechFailed, setSpeechFailed] = useState<Language | null>(null)
  const locale = recognitionLocales[language]
  const nativeAvailable = !!RecognitionClass && !missingLocales.includes(locale)
  const recognitionAvailable = !!wisprProvider || nativeAvailable
  const voiceAvailable = !!neuralVoice || typeof SpeechSynthesisUtterance !== 'undefined' && !!selectVoice(voices, language)

  useLayoutEffect(() => { callbacks.current = { onTranscript, onFinal } }, [onTranscript, onFinal])

  useEffect(() => {
    if (!synthesis) return
    const refresh = () => setVoices(synthesis.getVoices())
    refresh()
    synthesis.addEventListener('voiceschanged', refresh)
    return () => synthesis.removeEventListener('voiceschanged', refresh)
  }, [synthesis])

  useEffect(() => {
    if (!compactVoice('hi')) return
    const compact = new CompactNarrator()
    narrator.current = compact
    const unlock = (event: Event) => {
      if (event.isTrusted && (!(event instanceof KeyboardEvent) || event.key === 'Enter')) {
        void compact.unlock().catch(() => {})
      }
    }
    window.addEventListener('click', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      window.removeEventListener('click', unlock, true)
      window.removeEventListener('keydown', unlock, true)
      narrator.current = null
      compact.dispose()
    }
  }, [])

  const stop = useCallback(() => {
    const session = active.current?.session
    active.current = null
    session?.stop()
    narrator.current?.cancel()
    synthesis?.cancel()
    setListening(false)
  }, [synthesis])

  useLayoutEffect(() => {
    setListening(false)
    setRecognitionError('')
    setSpeechFailed(null)
    return () => {
      const session = active.current?.session
      active.current = null
      session?.stop()
      narrator.current?.cancel()
      synthesis?.cancel()
    }
  }, [language, privateMode, synthesis, wisprProvider])

  const listen = useCallback(() => {
    if (!recognitionAvailable || active.current || document.visibilityState === 'hidden') return false
    setRecognitionError('')
    narrator.current?.cancel()
    synthesis?.cancel()
    const attempt: { session?: DictationSession } = {}
    active.current = attempt
    setListening(true)
    const events = {
      onTranscript: (value: string) => {
        if (active.current === attempt && document.visibilityState !== 'hidden') callbacks.current.onTranscript(value)
      },
      onFinal: (value: string) => {
        if (active.current !== attempt) return
        active.current = null
        setListening(false)
        if (document.visibilityState !== 'hidden') callbacks.current.onFinal(value)
      },
      onError: (error: string) => {
        if (active.current !== attempt) return
        stop()
        if (error === 'language-not-supported' && !wisprProvider) {
          setMissingLocales(current => current.includes(locale) ? current : [...current, locale])
        } else if (error !== 'aborted') {
          setRecognitionError(error)
        }
      },
    }
    try {
      if (wisprProvider) attempt.session = wisprProvider.start(language, events)
      else if (RecognitionClass) attempt.session = startRecognition(new RecognitionClass(), language, events)
      if (active.current !== attempt) attempt.session?.stop()
      return active.current === attempt
    } catch (error) {
      events.onError(error instanceof Error && error.name === 'NotAllowedError' ? 'not-allowed' : 'unavailable')
      return false
    }
  }, [RecognitionClass, language, locale, recognitionAvailable, stop, synthesis, wisprProvider])

  const finish = useCallback(() => active.current?.session?.finish(), [])

  const speak = useCallback((text: string, privateText?: string, compact?: { text: string; privateText: string }) => {
    const content = privateMode ? privateText : text
    if (!content?.trim() || active.current || document.visibilityState === 'hidden') return
    setSpeechFailed(null)
    synthesis?.cancel()
    const fallback = () => {
      try {
        const spoke = synthesis && typeof SpeechSynthesisUtterance !== 'undefined' &&
          readAloud(synthesis, value => new SpeechSynthesisUtterance(value), language, content, false, undefined, error => {
            if (error.error !== 'canceled' && error.error !== 'interrupted') setSpeechFailed(language)
          })
        if (!spoke) setSpeechFailed(language)
      } catch {
        setSpeechFailed(language)
      }
    }
    const compactContent = compact ? (privateMode ? compact.privateText : compact.text) : content
    if (neuralVoice && narrator.current) narrator.current.speak(compactContent, neuralVoice, language === 'hinglish', fallback)
    else fallback()
  }, [language, neuralVoice, privateMode, synthesis])

  const t = local(language)
  const micMessage = recognitionError === 'not-allowed' || recognitionError === 'service-not-allowed'
    ? t('Microphone access was denied. You can type instead.', 'माइक्रोफ़ोन की अनुमति नहीं मिली। आप टाइप कर सकते हैं।', 'માઇક્રોફોનની પરવાનગી મળી નથી. તમે ટાઇપ કરી શકો છો.', 'Microphone ki permission nahi mili. Aap type kar sakte hain.')
    : recognitionError === 'no-speech'
      ? t('No speech was detected. Try the microphone again or type.', 'आवाज़ सुनाई नहीं दी। माइक्रोफ़ोन फिर आज़माएँ या टाइप करें।', 'અવાજ સંભળાયો નથી. માઇક્રોફોન ફરી અજમાવો અથવા ટાઇપ કરો.', 'Awaaz sunai nahi di. Microphone phir try karein ya type karein.')
      : recognitionError === 'wispr-unavailable'
        ? t('Wispr speech input is unavailable. Check its connection in Settings or type.', 'Wispr से आवाज़ लेना उपलब्ध नहीं है। सेटिंग में कनेक्शन देखें या टाइप करें।', 'Wispr અવાજ ઇનપુટ ઉપલબ્ધ નથી. સેટિંગ્સમાં કનેક્શન તપાસો અથવા ટાઇપ કરો.', 'Wispr se awaaz nahi aa rahi. Settings mein connection check karein ya type karein.')
        : recognitionError
          ? t('Microphone dictation could not start. You can type instead.', 'माइक्रोफ़ोन से लिखना शुरू नहीं हो सका। आप टाइप कर सकते हैं।', 'માઇક્રોફોનથી લખવાનું શરૂ થઈ શક્યું નથી. તમે ટાઇપ કરી શકો છો.', 'Microphone shuru nahi hua. Aap type kar sakte hain.')
          : ''
  const voiceMessage = !voiceAvailable
    ? t('No read-aloud voice is available for this language. Follow the on-screen text.', 'इस भाषा में पढ़ने के लिए आवाज़ उपलब्ध नहीं है। स्क्रीन पर लिखा पढ़ें।', 'આ ભાષામાં વાંચવા માટે અવાજ ઉપલબ્ધ નથી. સ્ક્રીન પરનું લખાણ જુઓ.')
    : speechFailed === language
      ? t('Read aloud is unavailable right now. Follow the on-screen text.', 'अभी पढ़कर सुनाना उपलब्ध नहीं है। स्क्रीन पर लिखा पढ़ें।', 'હમણાં વાંચીને સંભળાવી શકાતું નથી. સ્ક્રીન પરનું લખાણ જુઓ.')
      : ''

  return { listen, finish, stop, speak, listening, recognitionAvailable, voiceAvailable, micMessage, voiceMessage }
}
