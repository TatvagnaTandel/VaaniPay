import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Language } from '../core/parser'
import {
  readAloud, selectVoice, speechLocales, startRecognition, type DictationProvider, type DictationSession, type Recognition,
} from '../core/speech'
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
  const active = useRef<{ session?: DictationSession } | null>(null)
  const callbacks = useRef({ onTranscript, onFinal })
  const [listening, setListening] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [missingLocales, setMissingLocales] = useState<string[]>([])
  const [recognitionError, setRecognitionError] = useState('')
  const [speechFailed, setSpeechFailed] = useState<Language | null>(null)
  const locale = speechLocales[language]
  const nativeAvailable = !!RecognitionClass && !missingLocales.includes(locale)
  const recognitionAvailable = !!wisprProvider || nativeAvailable
  const voiceAvailable = typeof SpeechSynthesisUtterance !== 'undefined' && !!selectVoice(voices, language)

  useLayoutEffect(() => { callbacks.current = { onTranscript, onFinal } }, [onTranscript, onFinal])

  useEffect(() => {
    if (!synthesis) return
    const refresh = () => setVoices(synthesis.getVoices())
    refresh()
    synthesis.addEventListener('voiceschanged', refresh)
    return () => synthesis.removeEventListener('voiceschanged', refresh)
  }, [synthesis])

  const stop = useCallback(() => {
    const session = active.current?.session
    active.current = null
    session?.stop()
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
      synthesis?.cancel()
    }
  }, [language, privateMode, synthesis, wisprProvider])

  const listen = useCallback(() => {
    if (!recognitionAvailable || active.current || document.visibilityState === 'hidden') return false
    setRecognitionError('')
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

  const speak = useCallback((text: string, privateText?: string) => {
    if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined' || active.current || document.visibilityState === 'hidden') return
    setSpeechFailed(null)
    try {
      readAloud(synthesis, content => new SpeechSynthesisUtterance(content), language, text, privateMode, privateText, error => {
        if (error.error !== 'canceled' && error.error !== 'interrupted') setSpeechFailed(language)
      })
    } catch {
      setSpeechFailed(language)
    }
  }, [language, privateMode, synthesis])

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
