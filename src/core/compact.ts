/// <reference types="vite/client" />

import type { Language } from './parser'

type IndicVoice = 'hi' | 'gu'
type Voice = IndicVoice | 'en'
type Model = { sampleRate: number; maxTokens: number; choice: { paceScale: number } }

const words = {
  en: 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '),
  hi: 'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' '),
  gu: 'શૂન્ય એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ એકવીસ બાવીસ તેવીસ ચોવીસ પચીસ છવીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ ત્રીસ એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ છત્રીસ સાડત્રીસ આડત્રીસ ઓગણચાલીસ ચાલીસ એકતાલીસ બેતાલીસ ત્રેતાલીસ ચુમ્માલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ ઓગણપચાસ પચાસ એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ સાઠ એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ છાસઠ સડસઠ અડસઠ ઓગણસિત્તેર સિત્તેર એકોતેર બોતેર તોતેર ચુમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણાએંસી એંસી એક્યાસી બ્યાસી ત્ર્યાસી ચોર્યાસી પંચ્યાસી છ્યાસી સિત્યાસી ઇઠ્યાસી નેવ્યાસી નેવું એકાણું બાણું ત્રાણું ચોરાણું પંચાણું છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું'.split(' '),
}

const englishTens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const scales = { 100: ['hundred', 'सौ', 'સો'], 1000: ['thousand', 'हज़ार', 'હજાર'], 100000: ['lakh', 'लाख', 'લાખ'], 10000000: ['crore', 'करोड़', 'કરોડ'] }

function wholeNumber(value: number, voice: Voice): string {
  if (value < 100) {
    if (voice !== 'en' || value < 20) return words[voice][value]
    const ones = value % 10
    return englishTens[Math.floor(value / 10) - 2] + (ones ? ' ' + words.en[ones] : '')
  }
  if (voice !== 'en' && value === 150) return voice === 'hi' ? 'डेढ़ सौ' : 'દોઢસો'
  if (voice !== 'en' && value === 250) return voice === 'hi' ? 'ढाई सौ' : 'અઢીસો'
  const scale = value >= 1e7 ? 1e7 : value >= 1e5 ? 1e5 : value >= 1000 ? 1000 : 100
  const rest = value % scale
  return [wholeNumber(Math.floor(value / scale), voice), scales[scale][voice === 'en' ? 0 : voice === 'hi' ? 1 : 2], rest ? wholeNumber(rest, voice) : ''].filter(Boolean).join(' ')
}

const hinglishWords: Record<string, string> = {
  payment: 'पेमेंट', details: 'डिटेल्स', lein: 'लें', sahi: 'सही',
  rakam: 'रक़म', screen: 'स्क्रीन', rupees: 'रुपये', chunein: 'चुनें',
}

function normalizeDigits(text: string) {
  return text.normalize('NFKC').replace(/[०-९૦-૯]/gu, digit => String(digit.charCodeAt(0) - (digit >= '૦' ? 0x0ae6 : 0x0966)))
}

export function compactTranscript(text: string, voice: IndicVoice) {
  const normalized = normalizeDigits(text)
  const transcript = voice === 'hi' ? normalized.replace(/\bkuchh?\s+to\b/giu, 'कुछ तो') : normalized
  return transcript.replace(/(?<![\p{L}\p{N}])(₹\s*)?(\d+(?:,\d+)*(?:\.\d+)?)(?![\p{L}\p{N}]|[,.]\d)/gu, (original, currency, number: string) => {
    const [integer, fraction] = number.replaceAll(',', '').split('.')
    const value = Number(integer)
    if (currency || !Number.isSafeInteger(value)) return original
    const words = wholeNumber(value, voice)
    if (!fraction) return words
    const decimal = voice === 'hi' ? 'दशमलव' : 'દશાંશ'
    return [words, decimal, ...Array.from(fraction, digit => wholeNumber(Number(digit), voice))].join(' ')
  })
}

function englishText(text: string) {
  const acronyms = { QR: 'cue are', UPI: 'you pee eye', ID: 'eye dee' }
  return text.replace(/\b(QR|UPI|ID)\b/g, (_, acronym: keyof typeof acronyms) => acronyms[acronym])
    .replace(/(?<![\p{L}\p{M}\p{N}.,:+/−-])(₹\s*)?(\d+(?:,\d+)*(?:\.\d+)?)(?![\p{L}\p{M}\p{N}:+/−-]|[,.]\d)/gu,
      (original, currency, amount: string) => {
        const [integer, fraction = ''] = amount.split('.')
        if (integer.includes(',') && !/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})$/.test(integer)) return original
        const value = Number(integer.replaceAll(',', ''))
        if (!Number.isSafeInteger(value) || (!currency && /^0\d/.test(integer))) return original
        const whole = wholeNumber(value, 'en')
        if (!currency) return fraction ? `${whole} point ${Array.from(fraction, digit => words.en[Number(digit)]).join(' ')}` : whole
        if (fraction.length > 2) return original
        const paise = Number(fraction.padEnd(2, '0'))
        const rupeeText = `${whole} ${value === 1 ? 'rupee' : 'rupees'}`
        if (!paise) return rupeeText
        const paiseText = `${wholeNumber(paise, 'en')} ${paise === 1 ? 'paisa' : 'paise'}`
        return value ? `${rupeeText} and ${paiseText}` : paiseText
      })
}

export function compactText(text: string, voice: Voice, hinglish = false): string | undefined {
  const normalized = normalizeDigits(text)
  // English G2P guesses unrelated words when it encounters unsupported letters.
  if (voice === 'en' && /(?=[^\u0000-\u007f])[\p{L}\p{M}]/u.test(normalized)) return
  const prepared = hinglish
    ? normalized.replace(/\b(?:payment|details|lein|sahi|rakam|screen|rupees|chunein)\b/giu, word => hinglishWords[word.toLowerCase()])
    : normalized
  const spoken = voice === 'en' ? englishText(prepared) : prepared.replace(/₹\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)(?!\d|[,.]\d)/gu, (original, amount: string) => {
    const [rupees, fraction = ''] = amount.replaceAll(',', '').split('.')
    if (!Number.isSafeInteger(Number(rupees))) return original
    const paise = Number(fraction.padEnd(2, '0'))
    const value = wholeNumber(Number(rupees), voice)
    if (voice === 'hi') return value + ' रुपये' + (paise ? ' और ' + wholeNumber(paise, voice) + ' पैसे' : '')
    return value + ' રૂપિયા' + (paise ? ' અને ' + wholeNumber(paise, voice) + ' પૈસા' : '')
  })
  // Compact skips digits in its phonemizer. Let the system voice handle numeric IDs.
  return /\p{Nd}|₹/u.test(spoken) ? undefined : spoken
}

const assetRoot = import.meta.env.BASE_URL + 'voices/compact/'
export function compactVoice(language: Language): Voice | undefined {
  if (typeof Worker === 'undefined' || typeof AudioContext === 'undefined' ||
      typeof DecompressionStream === 'undefined') return
  return language === 'hinglish' ? 'hi' : language
}

export class CompactNarrator {
  private audio?: AudioContext
  private source?: AudioBufferSourceNode
  private worker?: Worker
  private voice?: Voice
  private serial = 0
  private queue: Promise<void> = Promise.resolve()
  private manifest?: Promise<{ voices: Record<Voice, Model> }>

  async unlock() {
    this.audio ??= new AudioContext()
    return this.audio.resume()
  }

  cancel() {
    this.serial++
    this.source?.stop()
    this.source = undefined
  }

  dispose() {
    this.cancel()
    this.worker?.terminate()
    this.worker = undefined
    void this.audio?.close().catch(() => {})
  }

  private request(worker: Worker, message: object, expected: string): Promise<{ audio: Float32Array; sampleRate: number; unknown: string[] }> {
    return new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer)
        worker.onmessage = null
        worker.onerror = null
      }
      const fail = () => {
        done()
        reject(new Error('Compact voice unavailable'))
      }
      const timer = setTimeout(fail, 8000)
      worker.onerror = fail
      worker.onmessage = ({ data }) => {
        if (data.type === 'error') fail()
        else if (data.type === expected) {
          done()
          resolve(data)
        }
      }
      worker.postMessage(message)
    })
  }

  speak(text: string, voice: Voice, hinglish: boolean, fallback: () => void) {
    this.cancel()
    const serial = this.serial
    const spoken = compactText(text, voice, hinglish)
    const current = () => serial === this.serial && document.visibilityState !== 'hidden'
    const audio = this.audio
    if (!spoken || !audio || audio.state !== 'running') {
      if (current()) fallback()
      return
    }
    this.queue = this.queue.then(async () => {
      if (!current()) return
      try {
        this.manifest ??= fetch(assetRoot + 'manifest.json', { signal: AbortSignal.timeout(8000) }).then(response => {
          if (!response.ok) throw new Error('Voice manifest unavailable')
          return response.json()
        })
        const model = (await this.manifest).voices[voice]
        if (!current()) return
        if (!this.worker || this.voice !== voice) {
          this.worker?.terminate()
          this.worker = new Worker(assetRoot + 'worker.js', { type: 'module' })
          await this.request(this.worker, { type: 'load', choice: model.choice, language: voice }, 'ready')
          this.voice = voice
        }
        if (!current()) return
        const result = await this.request(this.worker, {
          type: 'play', text: spoken, sampleRate: model.sampleRate, maxTokens: model.maxTokens, speed: model.choice.paceScale,
        }, 'audio')
        if (!current()) return
        if (!result.audio.length || result.unknown.length) {
          fallback()
          return
        }
        const buffer = audio.createBuffer(1, result.audio.length, result.sampleRate)
        buffer.getChannelData(0).set(result.audio)
        const source = audio.createBufferSource()
        source.buffer = buffer
        source.connect(audio.destination)
        source.onended = () => { if (this.source === source) this.source = undefined }
        this.source = source
        source.start()
      } catch {
        this.worker?.terminate()
        this.worker = undefined
        this.manifest = undefined
        if (current()) fallback()
      }
    })
  }
}
