import { useEffect, useMemo, useReducer, useRef, useState, type FormEvent } from 'react'
import {
  Activity, ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, BookOpen,
  Check, CircleHelp, Eye, EyeOff, Fingerprint, Keyboard, Languages, LockKeyhole, Mic,
  Pill, QrCode, ReceiptText, Settings2, ShieldCheck, Square, TriangleAlert, Users, Wallet,
} from 'lucide-react'
import { confirmAlias, contacts, resolveContacts, type Contact } from './core/contacts'
import {
  createPaymentState, emptyDraft, paymentReducer, paymentSnapshot, type PaymentDraft as Draft, type Transaction,
} from './core/engine'
import { parseIntent, type Language } from './core/parser'
import { getScenarios } from './core/practice'
import { createWisprProvider, wisprTokenExpiry } from './core/wispr'
import { WisprSettings } from './ui/WisprSettings'
import { QRScanner, useSpeech } from './ui/Media'
import { contactPayee, draftFor, isApproval, isCancellation } from './ui/command'
import { contactDescription, languageNames, locales, local, money, prompts, shieldExplanation } from './ui/copy'

type Page = 'assistant' | 'activity' | 'practice' | 'settings' | 'help'
type AccessMode = 'beginner' | 'visual' | 'motor' | 'independent'
type TextSize = 'standard' | 'large' | 'larger'

const storage = {
  payment: 'vaanipay.payment.v1',
  language: 'vaanipay.language.v1',
  aliases: 'vaanipay.aliases.v1',
  preferences: 'vaanipay.preferences.v1',
}

function readLocal(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

function saveLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Storage can be disabled. */ }
}

function initialLanguage(): Language {
  const value = readLocal(storage.language)
  return typeof value === 'string' && Object.hasOwn(languageNames, value) ? value as Language : 'en'
}

function initialPreferences() {
  const saved = readLocal(storage.preferences) as Record<string, unknown> | null
  const sizes = ['standard', 'large', 'larger']
  const modes = ['beginner', 'visual', 'motor', 'independent']
  return {
    mode: modes.includes(String(saved?.mode)) ? saved?.mode as AccessMode : 'beginner' as AccessMode,
    textSize: sizes.includes(String(saved?.textSize)) ? saved?.textSize as TextSize : 'standard' as TextSize,
    highContrast: saved?.highContrast === true,
    darkMode: saved?.darkMode === true,
    privateMode: saved?.privateMode === true,
  }
}

function initialAliases(): Record<string, string> {
  const saved = readLocal(storage.aliases)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).filter(([, id]) => contacts.some((contact) => contact.id === id)))
}

function inactive(phase: string) {
  return phase === 'idle' || phase === 'completed' || phase === 'cancelled' || phase === 'failed'
}

function WalletActivity({ transactions, language }: { transactions: Transaction[]; language: Language }) {
  const t = local(language)
  return transactions.length ? (
    <ul className="activity-list">
      {[...transactions].reverse().map((transaction) => (
        <li className="activity-row" key={transaction.id}>
          <span className="activity-icon"><ArrowUpRight aria-hidden="true" size={20} /></span>
          <span className="activity-name">
            <strong>{transaction.recipient.name}</strong>
            <small>{new Intl.DateTimeFormat(locales[language], { dateStyle: 'medium' }).format(transaction.createdAt)}</small>
          </span>
          <span className="activity-amount">−{money(transaction.amount, language)}</span>
        </li>
      ))}
    </ul>
  ) : (
    <div className="empty-activity">
      <span className="activity-icon"><ReceiptText aria-hidden="true" size={20} /></span>
      <div>
        <strong>{t('No payments yet', 'अभी कोई भुगतान नहीं', 'હજુ કોઈ ચુકવણી નથી')}</strong>
        <p>{t('After you try a payment, you’ll find it here.', 'पहली बार पैसे भेजने के बाद, उसका हिसाब यहाँ दिखेगा।', 'પહેલી ચુકવણી કરશો ત્યારે તેની વિગતો અહીં દેખાશે.', 'Pehli payment ke baad uski details yahan dikhegi.')}</p>
      </div>
    </div>
  )
}

export default function App() {
  const [state, dispatch] = useReducer(paymentReducer, undefined, () => createPaymentState(readLocal(storage.payment)))
  const [language, setLanguage] = useState(initialLanguage)
  const [preferences, setPreferences] = useState(initialPreferences)
  const [wisprToken, setWisprToken] = useState('')
  const wisprProvider = useMemo(() => createWisprProvider(wisprToken), [wisprToken])
  const [aliases, setAliases] = useState(initialAliases)
  const [page, setPage] = useState<Page>('assistant')
  const [mobileStarted, setMobileStarted] = useState(false)
  const [tourStep, setTourStep] = useState<number | null>(() => readLocal('vaanipay.tour.v1') === true ? null : 0)
  const [input, setInput] = useState('')
  const [inputNote, setInputNote] = useState('')
  const [showContacts, setShowContacts] = useState(false)
  const [pendingAlias, setPendingAlias] = useState<{ phrase: string; id: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const [reviewedVoiceCommand, setReviewedVoiceCommand] = useState('')
  const composer = useRef<HTMLTextAreaElement>(null)
  const pageHeading = useRef<HTMLHeadingElement>(null)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const lastPage = useRef<Page>('assistant')
  const lastStep = useRef('idle')
  const lastSpeech = useRef('')
  const dictationBase = useRef('')
  const t = useMemo(() => local(language), [language])
  const examples = prompts(language)
  const { phase, draft, interrupted, shield, result } = state
  const account = state.accounts[state.mode]
  const inPractice = state.mode === 'practice'
  const scenarios = useMemo(() => getScenarios(language), [language])
  const scenario = scenarios.find((item) => item.id === state.scenario)
  const familyPayee = contacts.some((contact) => contact.id === draft?.recipient?.id && contact.kind === 'family')
  const highContrast = preferences.highContrast || preferences.mode === 'visual'
  const detailedGuidance = preferences.mode === 'beginner' || preferences.mode === 'visual'
  const practiceGuidance = scenario && state.practiceCompletions[scenario.id] < 3
  const savedCandidates = draft?.recipientRef ? resolveContacts(draft.recipientRef, aliases) : []
  const canOfferContacts = draft?.action === 'send' && !draft.recipient
  const candidates = savedCandidates.length > 1 ? savedCandidates : showContacts
    ? draft?.recipientRef === 'pharmacist' ? contacts.filter((contact) => contact.kind === 'merchant') : contacts
    : []
  const draftAmount = draft?.amount == null ? '' : money(draft.amount, language)
  const payee = draft?.recipient?.name ?? ''
  const readBack = t(
    `You’re about to send ${draftAmount} from your demo balance to ${payee}. Does that look right?`,
    `आपके डेमो खाते से ${payee} को ${draftAmount} भेजने हैं। क्या यह सही है?`,
    `તમારા ડેમો ખાતામાંથી ${payee}ને ${draftAmount} મોકલવાના છે. બરાબર છે?`,
    `Aapke demo account se ${payee} ko ${draftAmount} bhejne hain. Sahi hai?`,
  )
  const privateReadBack = t(
    `This payment is for ${payee}. Check the amount on screen. Does that look right?`,
    `पैसे ${payee} को भेजने हैं। स्क्रीन पर रकम देख लें। क्या यह सही है?`,
    `પૈસા ${payee}ને મોકલવાના છે. સ્ક્રીન પર રકમ જોઈ લો. બરાબર છે?`,
    `Paise ${payee} ko bhejne hain. Rakam screen par dekh lein. Sahi hai?`,
  )
  const onTranscript = (sentence: string) => {
    const base = dictationBase.current
    const separator = base && !/\s$/u.test(base) ? ' ' : ''
    setInput(sentence ? `${base}${separator}${sentence}` : base)
  }
  const onFinal = (sentence: string) => {
    if (!sentence) return
    onTranscript(sentence)
    if (!dictationBase.current.trim() && (phase === 'idle' || phase === 'listening') && !draft) interpret(sentence, true)
  }
  const speech = useSpeech({ language, privateMode: preferences.privateMode, onTranscript, onFinal, wisprProvider })
  const stopSpeech = speech.stop

  useEffect(() => {
    if (!wisprToken) return
    const expiry = wisprTokenExpiry(wisprToken) ?? Date.now()
    const timeout = window.setTimeout(() => setWisprToken(''), Math.max(0, expiry - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [wisprToken])

  useEffect(() => { saveLocal(storage.payment, paymentSnapshot(state)) }, [state])
  useEffect(() => { saveLocal(storage.language, language) }, [language])
  useEffect(() => { saveLocal(storage.aliases, aliases) }, [aliases])
  useEffect(() => { saveLocal(storage.preferences, preferences) }, [preferences])
  useEffect(() => {
    document.documentElement.lang = locales[language]
    return () => { document.documentElement.lang = 'en' }
  }, [language])

  useEffect(() => {
    const interrupt = () => {
      if (document.visibilityState !== 'hidden') return
      pause()
    }
    const pause = () => {
      stopSpeech()
      dispatch({ type: 'INTERRUPT' })
    }
    document.addEventListener('visibilitychange', interrupt)
    window.addEventListener('pagehide', pause)
    return () => {
      document.removeEventListener('visibilitychange', interrupt)
      window.removeEventListener('pagehide', pause)
    }
  }, [stopSpeech])

  useEffect(() => {
    if (phase === 'listening' && !speech.listening) dispatch({ type: 'STOP_LISTEN', now: Date.now() })
  }, [phase, speech.listening])

  useEffect(() => {
    if (phase === 'verifying' && !shield && !interrupted) dispatch({ type: 'VERIFY', now: Date.now() })
  }, [phase, shield, interrupted])

  useEffect(() => {
    if (!scenario || !inPractice) return
    const outcome = phase === 'blocked' && shield?.reasons.some((rule) => rule.id === 'direction')
      ? 'blocked' : phase === 'completed' && result?.kind === 'balance'
        ? 'balance' : phase === 'completed' && result?.kind === 'payment' ? 'completed' : null
    if (outcome === scenario.expected && !state.practiceRecorded) {
      dispatch({ type: 'COMPLETE_SCENARIO', scenario: scenario.id })
    }
  }, [phase, result, scenario, shield, inPractice, state.practiceRecorded])

  let stepTitle = ''
  let stepText = ''
  let privateStepText = ''
  if (interrupted) {
    stepTitle = t('Resume your draft?', 'ड्राफ्ट फिर से शुरू करें?', 'ડ્રાફ્ટ ફરી શરૂ કરો?', 'Draft phir se shuru karein?')
    stepText = t('Your payment is on hold. Open the draft to check it again, or discard it.', 'आपका भुगतान रुका हुआ है। फिर से देखने के लिए ड्राफ्ट खोलें या उसे हटा दें।', 'તમારી ચુકવણી અટકેલી છે. ફરી ચકાસવા ડ્રાફ્ટ ખોલો અથવા કાઢી નાખો.', 'Payment ruki hui hai. Dobara check karne ke liye draft kholein ya hata dein.')
  } else if (phase === 'clarifying' && draft) {
    if (draft.action === 'receive') {
      stepTitle = t('Check a refund QR', 'रिफंड QR जाँचें', 'રિફંડ QR ચકાસો', 'Refund ka QR check karein')
      stepText = t('Scan the QR to see whether it would bring money in or send money out.', 'QR स्कैन करके देखें कि इससे पैसे आएँगे या आपके खाते से जाएँगे।', 'QR સ્કેન કરીને જુઓ કે પૈસા આવશે કે તમારા ખાતામાંથી જશે.', 'QR scan karke dekhein ki paise aayenge ya aapke account se jayenge.')
    } else if (canOfferContacts) {
      stepTitle = t('Who should receive it?', 'पैसे किसे भेजने हैं?', 'પૈસા કોને મોકલવા છે?', 'Paise kise bhejne hain?')
      stepText = candidates.length > 1 && savedCandidates.length > 1
        ? t('More than one saved contact matches. Pick the person you meant.', 'एक से ज़्यादा संपर्क मेल खाते हैं। सही व्यक्ति चुनें।', 'એકથી વધુ સાચવેલા સંપર્કો મેળ ખાય છે. યોગ્ય વ્યક્તિ પસંદ કરો.', 'Ek se zyada saved contacts mil gaye. Sahi vyakti chunein.')
        : draft.recipientRef === 'pharmacist'
          ? t('Choose your saved pharmacist or scan their QR.', 'अपने दवा वाले का संपर्क चुनें या उनका QR स्कैन करें।', 'સાચવેલા દવાવાળાને પસંદ કરો અથવા તેમનો QR સ્કેન કરો.', 'Saved davawale ko chunein ya unka QR scan karein.')
          : t('Choose a saved contact, enter a name, or scan their QR.', 'संपर्क चुनें, नाम लिखें या उनका QR स्कैन करें।', 'સાચવેલો સંપર્ક પસંદ કરો, નામ દાખલ કરો અથવા તેમનો QR સ્કેન કરો.', 'Saved contact chunein, naam likhein, ya unka QR scan karein.')
    } else if (draft.action === 'unknown') {
      stepTitle = t('Tell me what you want to do', 'बताएँ कि आपको क्या करना है', 'તમે શું કરવા માંગો છો તે કહો', 'Batayein ki aap kya karna chahte hain')
      stepText = t('Tell me who to pay and how much, or ask for your balance.', 'बताएँ कि किसे और कितने पैसे भेजने हैं, या अपना बैलेंस पूछें।', 'કોને અને કેટલા પૈસા મોકલવા છે તે કહો, અથવા તમારું બેલેન્સ પૂછો.', 'Batayein kisko aur kitne paise bhejne hain, ya apna balance poochhein.')
    } else {
      stepTitle = t('What is the amount?', 'राशि कितनी है?', 'રકમ કેટલી છે?', 'Kitne paise bhejne hain?')
      stepText = draft.amountAmbiguous
        ? t('Enter one exact amount in rupees.', 'रुपयों में एक सही राशि लिखें।', 'રૂપિયામાં એક ચોક્કસ રકમ દાખલ કરો.', 'Rupees mein sirf ek sahi rakam likhein.')
        : t('Enter the amount to send in rupees.', 'भेजने की राशि रुपयों में लिखें।', 'મોકલવાની રકમ રૂપિયામાં દાખલ કરો.', 'Bhejne ki rakam rupees mein likhein.')
    }
  } else if (phase === 'scanning') {
    stepTitle = t('Scan a payment QR', 'भुगतान QR स्कैन करें', 'ચુકવણી QR સ્કેન કરો', 'Payment QR scan karein')
  } else if (phase === 'awaiting_confirmation') {
    stepTitle = t('Review the payment', 'पैसे भेजने से पहले देख लें', 'પૈસા મોકલતાં પહેલાં ચકાસી લો', 'Payment ki details dekh lein')
    stepText = readBack
    privateStepText = privateReadBack
  } else if (phase === 'verifying') {
    stepTitle = shield?.level === 'CAUTION'
      ? t('Check this warning', 'यह चेतावनी देखें', 'આ ચેતવણી ચકાસો', 'Yeh warning padhein')
      : t('Checking payment details', 'भुगतान के विवरण जाँच रहे हैं', 'ચુકવણીની વિગતો ચકાસી રહ્યા છીએ', 'Payment ki details check ho rahi hain')
    stepText = shield?.reasons.map((rule) => shieldExplanation(rule.id, rule.text, language)).join(' ') ?? ''
  } else if (phase === 'blocked') {
    stepTitle = t('Payment blocked', 'भुगतान रोका गया', 'ચુકવણી અટકાવી', 'Payment rok diya gaya')
    stepText = shield?.reasons.map((rule) => shieldExplanation(rule.id, rule.text, language)).join(' ') ?? ''
  } else if (phase === 'authenticating') {
    stepTitle = t('Authorize simulated payment', 'सिम्युलेटेड भुगतान की अनुमति दें', 'સિમ્યુલેટેડ ચુકવણીને અધિકૃત કરો', 'Simulated payment ki ijazat dein')
    stepText = shield?.level === 'OK'
      ? t('The details are checked. Tap the button below when you’re ready to finish this demo payment.', 'जानकारी जाँच ली है। तैयार हों तो डेमो भुगतान पूरा करने के लिए नीचे का बटन दबाएँ।', 'વિગતો ચકાસી લીધી છે. તૈયાર હો ત્યારે ડેમો ચુકવણી પૂરી કરવા નીચેનું બટન દબાવો.', 'Details check ho gayi hain. Jab taiyar hon, demo payment poori karne ke liye neeche ka button dabayein.')
      : t('You’ve confirmed the warning. Tap the button below to finish this demo payment.', 'आपने चेतावनी देखकर पुष्टि कर दी है। डेमो भुगतान पूरा करने के लिए नीचे का बटन दबाएँ।', 'તમે ચેતવણી જોઈને પુષ્ટિ કરી છે. ડેમો ચુકવણી પૂરી કરવા નીચેનું બટન દબાવો.', 'Aapne warning dekh kar confirm kiya hai. Demo payment poori karne ke liye neeche ka button dabayein.')
  } else if (phase === 'completed') {
    const transaction = result?.kind === 'payment' ? result.transaction : null
    stepTitle = transaction ? t('Simulated payment complete', 'सिम्युलेटेड भुगतान पूरा हुआ', 'સિમ્યુલેટેડ ચુકવણી પૂર્ણ', 'Simulated payment poora hua') : t('Your current balance', 'आपका वर्तमान बैलेंस', 'તમારું વર્તમાન બેલેન્સ', 'Aapka abhi ka balance')
    if (transaction) {
      const amount = money(transaction.amount, language)
      stepText = t(
        `${amount} sent to ${transaction.recipient.name}. Reference ${transaction.id}.`,
        `${transaction.recipient.name} को ${amount} भेजे गए। संदर्भ ${transaction.id}।`,
        `${transaction.recipient.name}ને ${amount} મોકલાયા. સંદર્ભ ${transaction.id}.`,
        `${transaction.recipient.name} ko ${amount} bheje gaye. Reference ${transaction.id}.`,
      )
      privateStepText = t(
        `Simulated payment sent to ${transaction.recipient.name}. Reference ${transaction.id}.`,
        `सिम्युलेटेड भुगतान ${transaction.recipient.name} को भेजा गया। संदर्भ ${transaction.id}।`,
        `સિમ્યુલેટેડ ચુકવણી ${transaction.recipient.name}ને મોકલાઈ. સંદર્ભ ${transaction.id}.`,
        `Simulated payment ${transaction.recipient.name} ko bheja gaya. Reference ${transaction.id}.`,
      )
    } else if (result?.kind === 'balance') {
      stepText = money(result.balance, language)
      privateStepText = t('Your balance is displayed on screen.', 'आपका बैलेंस स्क्रीन पर है।', 'તમારું બેલેન્સ સ્ક્રીન પર છે.', 'Aapka balance screen par dikh raha hai.')
    }
  } else if (phase === 'failed') {
    stepTitle = t('Payment failed', 'भुगतान विफल', 'ચુકવણી નિષ્ફળ', 'Payment fail ho gaya')
    stepText = state.error === 'insufficient_funds'
      ? t('Your simulated balance is too low for this payment.', 'इस भुगतान के लिए सिम्युलेटेड बैलेंस कम है।', 'આ ચુકવણી માટે સિમ્યુલેટેડ બેલેન્સ ઓછું છે.', 'Is payment ke liye simulated balance mein paise kam hain.')
      : t('A simulated network error stopped the payment. Start a new request when you are ready.', 'सिम्युलेटेड नेटवर्क त्रुटि से भुगतान रुक गया। तैयार होने पर नया अनुरोध शुरू करें।', 'સિમ્યુલેટેડ નેટવર્ક ભૂલથી ચુકવણી અટકી. તૈયાર હો ત્યારે નવી વિનંતી શરૂ કરો.', 'Simulated network error ki wajah se payment ruk gaya. Jab taiyar hon, nayi request shuru karein.')
  } else if (phase === 'cancelled') {
    stepTitle = t('Payment cancelled', 'भुगतान रद्द हुआ', 'ચુકવણી રદ થઈ', 'Payment cancel ho gaya')
  }
  const spokenStep = [stepTitle, stepText].filter(Boolean).join('. ')
  const privateSpokenStep = [stepTitle, privateStepText || stepText].filter(Boolean).join('. ')
  const stepKey = page === 'assistant' ? (interrupted ? 'paused' : phase) : ''

  useEffect(() => {
    if (page !== lastPage.current) {
      if (page === 'assistant' && !stepTitle) composer.current?.focus()
      else pageHeading.current?.focus()
      lastPage.current = page
    }
    if (stepKey !== lastStep.current) {
      if (stepKey === 'idle') composer.current?.focus()
      else if (stepTitle) stepHeading.current?.focus()
      lastStep.current = stepKey
    }
  }, [page, stepKey, stepTitle])

  useEffect(() => {
    if (page !== 'assistant' || !stepTitle || speech.listening || !speech.voiceAvailable || document.visibilityState === 'hidden') return
    const message = preferences.privateMode ? privateSpokenStep : spokenStep
    if (message === lastSpeech.current) return
    lastSpeech.current = message
    if (phase === 'awaiting_confirmation' || phase === 'completed' || phase === 'blocked' ||
        shield?.level === 'CAUTION' || (detailedGuidance && !interrupted)) {
      speech.speak(spokenStep, privateSpokenStep)
    }
  }, [page, stepTitle, spokenStep, privateSpokenStep, speech, phase, shield, detailedGuidance, interrupted, preferences.privateMode])

  function changePage(next: Page) {
    if (next === page) return
    if (page === 'assistant') {
      speech.stop()
      if (!inactive(phase)) dispatch({ type: 'INTERRUPT' })
    }
    setPage(next)
  }

  function changePreference<K extends keyof typeof preferences>(key: K, value: (typeof preferences)[K]) {
    if (key === 'privateMode') speech.stop()
    setPreferences((current) => ({ ...current, [key]: value }))
  }

  function reset() {
    speech.stop()
    setReviewedVoiceCommand('')
    dispatch({ type: 'RESET' })
    setInput('')
    setInputNote('')
    setEditing(false)
    setShowContacts(false)
    setPendingAlias(null)
    lastSpeech.current = ''
  }

  function cancel() {
    speech.stop()
    setReviewedVoiceCommand('')
    dispatch({ type: 'CANCEL' })
    setInput('')
    setInputNote('')
    setEditing(false)
    setShowContacts(false)
    setPendingAlias(null)
  }

  function prefill(sentence: string) {
    if (interrupted) return
    speech.stop()
    if (inactive(phase) && phase !== 'idle') reset()
    setReviewedVoiceCommand('')
    setInput(sentence)
    setEditing(false)
    setInputNote('')
    setPage('assistant')
    requestAnimationFrame(() => composer.current?.focus())
  }

  function editCommand() {
    setEditing(true)
    setInput(reviewedVoiceCommand)
    requestAnimationFrame(() => {
      composer.current?.focus()
      composer.current?.select()
    })
  }

  function resolve(next: Draft, retainedCommand = '') {
    speech.stop()
    dispatch({ type: 'INTERPRET' })
    dispatch({ type: 'RESOLVE', draft: next, now: Date.now() })
    setEditing(false)
    setReviewedVoiceCommand(retainedCommand)
    setInput('')
    setInputNote('')
    setShowContacts(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    interpret(input.trim())
  }

  function interpret(text: string, auto = false) {
    if (!text || interrupted || phase === 'scanning' || phase === 'authenticating' || (!auto && speech.listening)) return
    speech.stop()
    const parsed = parseIntent(text, language)
    if (auto && (
      isApproval(text) || isCancellation(text) ||
      (parsed.action !== 'receive' && parsed.action !== 'balance' &&
        (parsed.action !== 'send' || (!parsed.recipientRef && parsed.amount === null)))
    )) return
    if (parsed.language !== language && parsed.action !== 'unknown') setLanguage(parsed.language)
    if (parsed.action === 'cancel' || isCancellation(text)) return cancel()
    if (parsed.action === 'confirm' || isApproval(text)) {
      if (phase === 'awaiting_confirmation') {
        setInput('')
        setReviewedVoiceCommand('')
        setEditing(false)
        dispatch({ type: 'CONFIRM', now: Date.now() })
      } else {
        setInputNote(t('Choose the action shown on screen to continue.', 'आगे बढ़ने के लिए स्क्रीन पर दिया गया विकल्प चुनें।', 'આગળ વધવા સ્ક્રીન પરની ક્રિયા પસંદ કરો.', 'Aage badhne ke liye screen par dikh raha option chunein.'))
      }
      return
    }
    const previous = inactive(phase) ? null : draft
    if (previous && parsed.action === 'balance') {
      setInputNote(t('Finish this payment or cancel the draft before checking your balance.', 'बैलेंस देखने से पहले यह भुगतान पूरा करें या ड्राफ्ट रद्द करें।', 'બેલેન્સ ચકાસતાં પહેલાં ચુકવણી પૂર્ણ કરો અથવા ડ્રાફ્ટ રદ કરો.', 'Balance dekhne se pehle yeh payment poora karein ya draft cancel karein.'))
      return
    }
    if (previous && parsed.action === 'unknown' && !parsed.recipientRef && parsed.amount === null && !parsed.ambiguity.includes('ambiguous_amount')) {
      const matches = resolveContacts(text, aliases)
      if (canOfferContacts && matches.length === 1) return selectContact(matches[0])
      if (canOfferContacts && matches.length > 1) {
        return resolve({ ...previous, recipientRef: text, recipientAmbiguous: true, recipient: null })
      }
      setInputNote(t('Enter a specific amount or choose the recipient you meant.', 'सही राशि लिखें या सही प्राप्तकर्ता चुनें।', 'ચોક્કસ રકમ દાખલ કરો અથવા યોગ્ય પ્રાપ્તકર્તા પસંદ કરો.', 'Sahi rakam likhein ya jise paise bhejne hain use chunein.'))
      return
    }
    const matches = parsed.recipientRef ? resolveContacts(parsed.recipientRef, aliases) : []
    setPendingAlias(null)
    resolve(draftFor(parsed, matches, previous, text), auto ? text : '')
  }

  function selectContact(contact: Contact) {
    if (!draft || interrupted) return
    const phrase = draft.recipientRef
    setPendingAlias(!inPractice && phrase && phrase !== 'pharmacist' && savedCandidates.length === 0
      ? { phrase, id: contact.id } : null)
    resolve({ ...draft, recipient: contactPayee(contact), recipientAmbiguous: false })
  }

  function startScan() {
    if (interrupted) return
    speech.stop()
    setReviewedVoiceCommand('')
    if (inactive(phase) && phase !== 'idle') reset()
    setPage('assistant')
    dispatch({ type: 'START_SCAN' })
  }

  function practiceScan() {
    setReviewedVoiceCommand('')
    dispatch({ type: 'START_SCAN' })
    dispatch({
      type: 'SCAN_MATCH',
      qr: { payee: 'Sharma Medical Store', address: 'sharma-medical@simulation', amount: 250, note: 'Practice purchase', recurring: false },
      now: Date.now(),
    })
  }

  function startPractice(item: NonNullable<typeof scenario>) {
    if (interrupted || !inactive(phase)) return
    reset()
    dispatch({ type: 'SET_MODE', mode: 'practice' })
    dispatch({ type: 'SET_SCENARIO', scenario: item.id })
    prefill(item.prompt)
  }

  function leavePractice() {
    if (interrupted || !inactive(phase)) return
    reset()
    dispatch({ type: 'SET_MODE', mode: 'main' })
    setPage('assistant')
  }

  const nav = [
    { page: 'assistant', label: t('Assistant', 'सहायक', 'સહાયક'), icon: AudioLines },
    { page: 'activity', label: t('Activity', 'गतिविधि', 'પ્રવૃત્તિ'), icon: Activity },
    { page: 'practice', label: t('Practice', 'अभ्यास', 'અભ્યાસ'), icon: BookOpen },
    { page: 'settings', label: t('Settings', 'सेटिंग्स', 'સેટિંગ્સ'), icon: Settings2 },
  ] as const
  const titles = {
    assistant: t('Payments in your own words', 'अपने शब्दों में पैसे भेजें', 'તમારા શબ્દોમાં પૈસા મોકલો', 'Apne shabdon mein paise bhejein'),
    activity: t('Payment activity', 'आपके लेन-देन', 'તમારા વ્યવહારો', 'Aapki payment activity'),
    practice: t('Practice payments', 'पैसे भेजने का अभ्यास', 'ચુકવણીનો અભ્યાસ', 'Payments ki practice'),
    settings: t('Your settings', 'आपकी सेटिंग्स', 'તમારી સેટિંગ્સ', 'Aapki settings'),
    help: t('Safety & help', 'सुरक्षा और मदद', 'સુરક્ષા અને મદદ', 'Safety aur madad'),
  }
  const intro = {
    assistant: t('Say it or type it. We’ll check the details together.', 'बोलें या लिखें। फिर साथ में जानकारी जाँचेंगे।', 'બોલો કે લખો. પછી આપણે સાથે વિગતો ચકાસીશું.', 'Boliye ya type kijiye. Phir saath mein details check karenge.'),
    activity: t('See who you paid and when.', 'देखें किसे और कब पैसे भेजे।', 'કોને અને ક્યારે પૈસા મોકલ્યા તે જુઓ.', 'Dekhein kise aur kab paise bheje.'),
    practice: t('Try everyday payments with a separate ₹10,000 practice balance.', 'अभ्यास के लिए अलग ₹10,000 हैं। रोज़ के लेन-देन आज़माएँ।', 'અભ્યાસ માટે અલગ ₹10,000 છે. રોજિંદી ચુકવણીઓ અજમાવો.', 'Roz ki payments azmayein. Practice ke liye alag ₹10,000 hain.'),
    settings: t('Choose how VaaniPay looks and speaks.', 'चुनें कि वाणीपे कैसा दिखे और कैसे बोले।', 'વાણીપે કેવી રીતે દેખાય અને બોલે તે પસંદ કરો.', 'Chunein ki VaaniPay kaise dikhe aur kaise bole.'),
    help: t('Know what to look for before you send money.', 'पैसे भेजने से पहले क्या देखें, यह जानें।', 'પૈસા મોકલતાં પહેલાં શું ચકાસવું તે જાણો.', 'Paise bhejne se pehle kya dekhna hai, jaan lein.'),
  }
  const helpLabel = titles.help
  const cancelLabel = t('Cancel', 'रद्द करें', 'રદ કરો', 'Cancel karein')
  const privacyLabel = t('Private mode', 'निजी मोड', 'ખાનગી મોડ', 'Private mode')
  const languageLabel = t('Language', 'भाषा', 'ભાષા')
  const scanLabel = t('Scan QR', 'QR स्कैन करें', 'QR સ્કેન કરો', 'QR scan karein')
  const continueLabel = t('Continue', 'आगे बढ़ें', 'આગળ વધો', 'Aage badhein')
  const balanceLabel = t('Check balance', 'बैलेंस देखें', 'બેલેન્સ જુઓ', 'Balance dekhein')
  const practiceLabel = t('Practice account', 'अभ्यास खाता', 'અભ્યાસ ખાતું', 'Practice account')
  const simulation = t('Simulation', 'डेमो', 'ડેમો', 'Demo')
  const demoLabel = t('Demo account', 'डेमो खाता', 'ડેમો ખાતું', 'Demo account')
  const assistantStep = page === 'assistant' && Boolean(stepTitle)
  const headerImage = page === 'assistant' && !assistantStep ? 'neighbourhood.webp' : page === 'practice' ? 'chai-practice.webp' : ''
  const canCompose = !interrupted && (phase === 'idle' || phase === 'listening' || (phase === 'clarifying' && draft?.action !== 'receive') || editing)
    && phase !== 'scanning' && phase !== 'authenticating'
  const tourVisible = tourStep !== null && page === 'assistant' && phase === 'idle' && !interrupted && (mobileStarted || !window.matchMedia('(max-width: 739px)').matches)
  const tourSteps = [
    { target: 'tour-scan', text: t('To pay using a QR code, tap Scan QR and point your camera at the code.', 'QR से भुगतान करने के लिए QR स्कैन करें दबाएँ और कैमरा कोड की ओर रखें।', 'QR થી ચૂકવણી કરવા QR સ્કેન કરો દબાવો અને કેમેરો કોડ સામે રાખો.', 'QR se payment ke liye Scan QR dabayein aur camera code ki taraf rakhein.') },
    { target: 'assistant-command', text: t('Or type who you want to pay and how much here. You can also use Speak if it is available.', 'या यहाँ लिखें कि किसे और कितने पैसे भेजने हैं। उपलब्ध होने पर बोलें भी दबा सकते हैं।', 'અથવા કોને અને કેટલા પૈસા મોકલવા છે તે અહીં લખો. ઉપલબ્ધ હોય તો બોલો પણ વાપરી શકો.', 'Ya yahan likhein kise aur kitne paise bhejne hain. Speak bhi istemaal kar sakte hain.') },
    { target: 'tour-continue', text: t('After typing, tap Continue. Then check the person and amount on the next screen before confirming.', 'लिखने के बाद आगे बढ़ें दबाएँ। पुष्टि से पहले अगली स्क्रीन पर नाम और राशि जाँचें।', 'લખ્યા પછી આગળ વધો દબાવો. પુષ્ટિ પહેલાં આગલી સ્ક્રીન પર નામ અને રકમ ચકાસો.', 'Likhne ke baad Continue dabayein. Confirm karne se pehle naam aur rakam check karein.') },
    { target: 'tour-continue', text: t('This is a practice demo. No real money is sent. Follow the on-screen steps to authorize the simulation.', 'यह अभ्यास डेमो है। असली पैसे नहीं भेजे जाते। सिम्युलेशन पूरा करने के लिए स्क्रीन पर दिए कदम अपनाएँ।', 'આ અભ્યાસ ડેમો છે. સાચા પૈસા મોકલાતા નથી. સિમ્યુલેશન પૂરું કરવા સ્ક્રીન પરનાં પગલાં અનુસરો.', 'Yeh practice demo hai. Asli paise nahi bheje jaate. Simulation ke liye screen par diye steps apnaayein.') },
  ]
  useEffect(() => {
    if (tourVisible && tourStep !== null) document.getElementById(tourSteps[tourStep].target)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [tourVisible, tourStep])
  useEffect(() => {
    if (tourStep !== null && (page !== 'assistant' || phase !== 'idle')) { saveLocal('vaanipay.tour.v1', true); setTourStep(null) }
  }, [page, phase, tourStep])
  function closeTour() { saveLocal('vaanipay.tour.v1', true); setTourStep(null) }

  const navButtons = nav.map(({ page: destination, label, icon: Icon }) => (
    <button className="nav-button" key={destination} type="button" aria-current={page === destination ? 'page' : undefined}
      onClick={() => changePage(destination)}>
      <Icon aria-hidden="true" size={21} /><span>{label}</span>
    </button>
  ))

  const languageSelect = (id: string) => (
    <select id={id} aria-label={languageLabel} value={language} onChange={(event) => {
      speech.stop()
      lastSpeech.current = ''
      setLanguage(event.target.value as Language)
    }}>
      {Object.entries(languageNames).map(([code, name]) => <option key={code} value={code} lang={locales[code as Language]}>{name}</option>)}
    </select>
  )

  const brand = (
    <button className="brand" type="button" onClick={() => changePage('assistant')} aria-label="VaaniPay">
      <span className="brand-wave"><AudioLines aria-hidden="true" size={24} strokeWidth={2.4} /></span>
      <span>Vaani<span>Pay</span></span>
    </button>
  )

  return (
    <div className="app-shell" data-mode={preferences.mode} data-contrast={highContrast ? 'high' : 'normal'} data-theme={preferences.darkMode ? 'dark' : 'light'} data-size={preferences.textSize} data-tour={tourVisible ? tourSteps[tourStep!].target : undefined} data-mobile-started={mobileStarted || Boolean(stepTitle) ? 'true' : 'false'} data-page={page}>
      <a className="skip-link" href="#main-content">{t('Skip to content', 'मुख्य सामग्री पर जाएँ', 'મુખ્ય સામગ્રી પર જાઓ')}</a>
      <aside className="sidebar">
        {brand}
        <nav className="sidebar-nav" aria-label={t('Main navigation', 'मुख्य नेविगेशन', 'મુખ્ય નેવિગેશન')}>{navButtons}</nav>
        <div className="sidebar-help">
          <button className="text-button" type="button" onClick={() => changePage('help')}><CircleHelp size={18} aria-hidden="true" /> {helpLabel}</button>
        </div>
      </aside>

      <main className="app-main" id="main-content" tabIndex={-1}>
        <div className="utility-bar">
          <div className="mobile-brand">
            {brand}
            <span className="mobile-account">{inPractice ? practiceLabel : demoLabel}</span>
          </div>
          <span className="account-indicator"><ShieldCheck size={17} aria-hidden="true" />{inPractice ? practiceLabel : demoLabel}</span>
          <div className="header-actions">
            <div className="language-control"><Languages size={20} aria-hidden="true" />{languageSelect('header-language')}</div>
            <button className="button secondary-button privacy-button" type="button" aria-pressed={preferences.privateMode}
              onClick={() => changePreference('privateMode', !preferences.privateMode)}>
              {preferences.privateMode ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}<span>{privacyLabel}</span>
            </button>
          </div>
        </div>
        {page !== 'assistant' && <header className={`page-header${headerImage ? ' page-header--photo' : assistantStep ? ' page-header--flow' : ''}`}>
          <div className="page-intro">
            <h1 className="page-title" ref={pageHeading} tabIndex={-1}>{titles[page]}</h1>
            {!assistantStep && <p className="page-description">{intro[page]}</p>}
          </div>
          {headerImage && <div className="page-photo"><img src={`/images/${headerImage}`} alt="" fetchPriority="high" /></div>}
        </header>}

        {page === 'assistant' && (
          <>
          {!stepTitle && <div className="mobile-start"><button className="button primary-button mobile-start-button" type="button" onClick={() => { setMobileStarted(true); requestAnimationFrame(() => composer.current?.focus()) }}><span>{t('Start a payment', 'भुगतान शुरू करें', 'ચુકવણી શરૂ કરો', 'Payment shuru karein')}</span><ArrowRight size={22} aria-hidden="true" /></button><p>{t('Speak, type or scan a QR code', 'बोलें, लिखें या QR कोड स्कैन करें', 'બોલો, લખો અથવા QR કોડ સ્કેન કરો', 'Bolein, likhein ya QR scan karein')}</p></div>}
          <div className={`dashboard-grid${stepTitle ? ' dashboard-grid--active' : ''}`}>
            <div className="assistant-column">
              {inPractice && scenario && (
                <aside className="notice practice-notice" aria-label={practiceLabel}>
                  <BookOpen size={21} aria-hidden="true" />
                  <div><strong>{scenario.title}</strong>{practiceGuidance && <p>{scenario.tip}</p>}</div>
                </aside>
              )}

              {stepTitle && (
                <section className={`panel flow-card${phase === 'blocked' ? ' notice--block' : shield?.level === 'CAUTION' && phase === 'verifying' ? ' notice--warn' : ''}`} aria-labelledby="flow-title">
                  <div className="attempt-header">
                    <span className="section-icon">
                      {phase === 'completed' ? <Check aria-hidden="true" /> : phase === 'blocked' || phase === 'failed' ? <TriangleAlert aria-hidden="true" /> : phase === 'authenticating' ? <LockKeyhole aria-hidden="true" /> : <AudioLines aria-hidden="true" />}
                    </span>
                    <div>
                      <h2 id="flow-title" ref={stepHeading} tabIndex={-1}>{stepTitle}</h2>
                      {phase === 'authenticating' && <span className="pill">{simulation}</span>}
                    </div>
                  </div>
                  {stepText && <p className="guidance-text">{stepText}</p>}
                  {!interrupted && !editing && reviewedVoiceCommand && (phase === 'clarifying' || phase === 'awaiting_confirmation') && (
                    <p className="guidance-text step-transcript">
                      <strong>{t('You said', 'आपने कहा', 'તમે કહ્યું', 'Aapne kaha')}</strong> <q>{reviewedVoiceCommand}</q>
                      {phase === 'clarifying' && <button className="button text-button" type="button" onClick={editCommand}>{t('Edit transcript', 'बोले हुए शब्द संपादित करें', 'બોલેલા શબ્દો સુધારો', 'Bole hue shabd badlein')}</button>}
                    </p>
                  )}

                  {!interrupted && phase === 'clarifying' && canOfferContacts && draftAmount && (
                    <dl className="details-list">
                      <div><dt>{t('Amount', 'रकम', 'રકમ', 'Rakam')}</dt><dd>{draftAmount}</dd></div>
                    </dl>
                  )}

                  {phase === 'awaiting_confirmation' && !interrupted && draft && (
                    <dl className="details-list">
                      <div><dt>{t('Recipient', 'प्राप्तकर्ता', 'પ્રાપ્તકર્તા', 'Paise kise jayenge')}</dt><dd>{payee || draft.qr?.payee}</dd></div>
                      <div><dt>{t('Amount', 'राशि', 'રકમ', 'Rakam')}</dt><dd>{draftAmount}</dd></div>
                      {draft.purpose && <div><dt>{t('Purpose', 'कारण', 'હેતુ', 'Kis liye')}</dt><dd>{draft.purpose}</dd></div>}
                    </dl>
                  )}

                  {!interrupted && phase === 'clarifying' && canOfferContacts && (
                    <div className="flow-options">
                      {candidates.map((contact) => (
                        <button className="button secondary-button option-button" type="button" key={contact.id} onClick={() => selectContact(contact)}>
                          <Users size={19} aria-hidden="true" />
                          <span className="option-content"><strong lang="en">{contact.name}</strong><small>{contactDescription(contact, language)}{contact.locality && <span lang="en">{` · ${contact.locality}`}</span>}</small></span>
                          <ArrowRight size={18} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                  {phase === 'awaiting_confirmation' && !interrupted && draft && familyPayee && (
                    <label className="setting-option request-source">
                      <input type="checkbox" checked={draft.familyRequest && !draft.requesterKnown}
                        onChange={(event) => resolve({ ...draft, familyRequest: event.target.checked, requesterKnown: !event.target.checked })} />
                      <span>{t('The request came from a number outside my contacts.', 'यह अनुरोध मेरे संपर्कों से बाहर के नंबर से आया।', 'આ વિનંતી મારા સંપર્કોની બહારના નંબરથી આવી.', 'Request aise number se aayi jo mere contacts mein nahi hai.')}</span>
                    </label>
                  )}

                  {phase === 'scanning' && !interrupted && (
                    <QRScanner language={language} onResult={(qr) => dispatch({ type: 'SCAN_MATCH', qr, now: Date.now() })}
                      onClose={() => {
                        if (!draft?.recipient && !draft?.recipientRef && draft?.amount == null && draft?.action !== 'receive') {
                          reset()
                          return
                        }
                        dispatch({ type: 'STOP_SCAN' })
                        if (draft?.recipient && draft.amount !== null) resolve(draft)
                      }} spoken={detailedGuidance} />
                  )}

                  <div className="flow-actions">
                    {interrupted ? (
                      <>
                        <button className="button primary-button" type="button" onClick={() => dispatch({ type: 'RESUME', now: Date.now() })}>{t('Resume draft', 'ड्राफ्ट फिर शुरू करें', 'ડ્રાફ્ટ ફરી શરૂ કરો', 'Draft kholein')}</button>
                        <button className="button secondary-button" type="button" onClick={cancel}>{t('Discard draft', 'ड्राफ्ट छोड़ें', 'ડ્રાફ્ટ કાઢી નાખો', 'Draft hata dein')}</button>
                      </>
                    ) : (
                      <>
                        {phase === 'clarifying' && (canOfferContacts || draft?.action === 'receive') && (
                          <>
                            {canOfferContacts && !candidates.length && <button className="button primary-button" type="button" onClick={() => setShowContacts(true)}><Users size={19} aria-hidden="true" />{t('Choose saved contact', 'सहेजा संपर्क चुनें', 'સાચવેલો સંપર્ક પસંદ કરો', 'Saved contact chunein')}</button>}
                            <button className="button secondary-button" type="button" onClick={startScan}><QrCode size={20} aria-hidden="true" />{scanLabel}</button>
                            {scenario?.id === 'scam' && draft?.action === 'receive' && <button className="button primary-button" type="button" onClick={practiceScan}>{t('Use practice QR', 'अभ्यास QR इस्तेमाल करें', 'અભ્યાસ QR વાપરો', 'Practice QR use karein')}</button>}
                          </>
                        )}
                        {phase === 'awaiting_confirmation' && (
                          <>
                            <button className="button primary-button" type="button" onClick={() => {
                              speech.stop()
                              setReviewedVoiceCommand('')
                              setEditing(false)
                              setInput('')
                              dispatch({ type: 'CONFIRM', now: Date.now() })
                            }}><Check size={20} aria-hidden="true" />{t('Yes, continue', 'हाँ, आगे बढ़ें', 'હા, આગળ વધો', 'Haan, aage badhein')}</button>
                            <button className="button secondary-button" type="button" onClick={editCommand}>{t('Correct details', 'विवरण सुधारें', 'વિગતો સુધારો', 'Details sudhaarein')}</button>
                          </>
                        )}
                        {phase === 'verifying' && shield?.level === 'CAUTION' && (
                          <button className="button primary-button" type="button" onClick={() => dispatch({ type: 'RECONFIRM', now: Date.now() })}>{t('Confirm again', 'फिर से पुष्टि करें', 'ફરી પુષ્ટિ કરો', 'Phir se confirm karein')}</button>
                        )}
                        {phase === 'blocked' && shield?.reasons.some((rule) => rule.id === 'recipient_mismatch') && !shield.reasons.some((rule) => rule.id === 'direction') && (
                          <button className="button secondary-button" type="button" onClick={startScan}><QrCode size={20} aria-hidden="true" />{t('Scan a different QR', 'दूसरा QR स्कैन करें', 'બીજો QR સ્કેન કરો', 'Doosra QR scan karein')}</button>
                        )}
                        {phase === 'blocked' && draft?.qr?.amount != null && shield?.reasons.every((rule) => rule.id === 'amount_mismatch') && (
                          <button className="button secondary-button" type="button" onClick={() => {
                            if (draft.qr?.amount != null) resolve({ ...draft, amount: draft.qr.amount, amountAmbiguous: false })
                          }}>{t('Correct to QR amount', 'QR की राशि इस्तेमाल करें', 'QRની રકમ વાપરો', 'QR wali rakam use karein')} ({money(draft.qr.amount, language)})</button>
                        )}
                        {phase === 'authenticating' && (
                          <button className="button primary-button" type="button" onClick={() => {
                            if (preferences.mode === 'motor') navigator.vibrate?.(30)
                            dispatch({ type: 'AUTHORIZE', now: Date.now() })
                          }}><Fingerprint size={22} aria-hidden="true" />{t('Authorize simulation', 'सिम्युलेशन की अनुमति दें', 'સિમ્યુલેશનને અધિકૃત કરો', 'Simulation ki ijazat dein')}</button>
                        )}
                        {!inactive(phase) && phase !== 'scanning' && (
                          <button className="button text-button" type="button" onClick={cancel}>{cancelLabel}</button>
                        )}
                        {inactive(phase) && (
                          <button className="button secondary-button" type="button" onClick={reset}>{t('Start a new request', 'नया अनुरोध शुरू करें', 'નવી વિનંતી શરૂ કરો', 'Nayi request shuru karein')}<ArrowRight aria-hidden="true" size={19} /></button>
                        )}
                      </>
                    )}
                  </div>
                </section>
              )}

              {pendingAlias && !interrupted && !inactive(phase) && draft?.recipient?.id === pendingAlias.id && (
                <aside className="notice">
                  <div><strong>{t('Save this alias?', 'यह उपनाम सहेजें?', 'આ ઉપનામ સાચવો?')}</strong>
                    <p>{pendingAlias.phrase} → {draft.recipient.name}</p></div>
                  <button className="button secondary-button" type="button" onClick={() => {
                    setAliases((current) => confirmAlias(current, pendingAlias.phrase, pendingAlias.id, true))
                    setPendingAlias(null)
                  }}>{t('Save alias', 'उपनाम सहेजें', 'ઉપનામ સાચવો')}</button>
                  <button className="button text-button" type="button" onClick={() => setPendingAlias(null)}>{t('Skip', 'छोड़ें', 'છોડો')}</button>
                </aside>
              )}

              {canCompose && (
                <form className="panel assistant-card" onSubmit={submit}>
                  <div className="card-heading">
                    <span className="section-icon"><AudioLines aria-hidden="true" size={24} /></span>
                    <div>
                      <h2><label htmlFor="assistant-command">{editing ? t('Enter a correction', 'सुधार लिखें', 'સુધારો દાખલ કરો', 'Sudhaar likhein') : t('What would you like to do?', 'आप क्या करना चाहेंगे?', 'તમે શું કરવા માંગો છો?', 'Aap kya karna chahenge?')}</label></h2>
                      <p>{t('Use your keyboard or microphone.', 'कीबोर्ड या माइक्रोफ़ोन इस्तेमाल करें।', 'કીબોર્ડ અથવા માઇક્રોફોન વાપરો.', 'Keyboard ya microphone istemaal kijiye.')}</p>
                    </div>
                  </div>
                  {!stepTitle && <p className="first-step-guide">{t('1. Speak or type what you want to do.  2. Check the details.  3. Choose Continue.', '1. बोलें या लिखें कि क्या करना है।  2. जानकारी जाँचें।  3. आगे बढ़ें दबाएँ।', '1. શું કરવું છે તે બોલો અથવા લખો.  2. વિગતો તપાસો.  3. આગળ વધો દબાવો.', '1. Bolein ya likhein kya karna hai.  2. Details check karein.  3. Aage badhein dabayein.')}</p>}
                  <textarea className="assistant-input" id="assistant-command" ref={composer}
                    placeholder={phase === 'clarifying' || editing ? t('Enter a name or an amount…', 'नाम या राशि लिखें…', 'નામ અથવા રકમ દાખલ કરો…', 'Naam ya rakam likhein…') : examples[0]}
                    value={input} rows={3} onChange={(event) => {
                      if (speech.listening) speech.stop()
                      setReviewedVoiceCommand('')
                      setInput(event.target.value)
                      setInputNote('')
                    }}
                    aria-describedby="composer-help"
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey)) return
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }} />
                  <div className="composer-actions">
                    {speech.recognitionAvailable && <button className="button icon-button mic-button" type="button"
                      onClick={() => {
                        if (speech.listening) return speech.finish()
                        dictationBase.current = input === reviewedVoiceCommand ? '' : input
                        setInputNote('')
                        if (speech.listen()) {
                          setReviewedVoiceCommand('')
                          if (phase === 'idle') dispatch({ type: 'LISTEN' })
                        }
                      }}
                      aria-pressed={speech.listening}>
                      {speech.listening ? <Square size={20} aria-hidden="true" /> : <Mic size={22} aria-hidden="true" />}
                      <span>{speech.listening ? t('Finish', 'पूरा करें', 'પૂરું કરો', 'Poora karein') : t('Speak', 'बोलें', 'બોલો', 'Bolein')}</span>
                    </button>}
                    <button id="tour-continue" className="button primary-button" type="submit" disabled={!input.trim() || speech.listening}>{continueLabel}<ArrowRight aria-hidden="true" size={20} /></button>
                  </div>
                  <button id="tour-scan" className="button secondary-button composer-scan" type="button" onClick={startScan} disabled={interrupted || !inactive(phase)}><QrCode size={20} aria-hidden="true" />{scanLabel}</button>
                  <p className="composer-note" id="composer-help" role="status">
                    {speech.listening && <AudioLines aria-hidden="true" size={19} />}
                    {!speech.recognitionAvailable && <Keyboard aria-hidden="true" size={19} />}
                    {speech.listening
                      ? t('Listening…', 'सुन रहे हैं…', 'સાંભળીએ છીએ…', 'Sun rahe hain…')
                      : wisprProvider
                        ? t('Wispr Flow listens until you pause.', 'Wispr Flow आपके रुकने तक सुनता है।', 'Wispr Flow તમે થોભો ત્યાં સુધી સાંભળે છે.', 'Wispr Flow aapke rukne tak sunta hai.')
                        : speech.recognitionAvailable
                          ? t('Tap Speak, then pause when you’re done.', 'बोलें दबाएँ और अपनी बात पूरी होने पर रुक जाएँ।', 'બોલો દબાવો અને વાત પૂરી થાય ત્યારે થોભો.', 'Bolein dabayein aur baat poori ho to ruk jaayein.')
                          : t('Browser microphone input is unavailable. Type or use your device’s dictation.', 'ब्राउज़र का माइक्रोफ़ोन इनपुट उपलब्ध नहीं है। लिखें या डिवाइस डिक्टेशन इस्तेमाल करें।', 'બ્રાઉઝર માઇક્રોફોન ઉપલબ્ધ નથી. ટાઇપ કરો અથવા ડિવાઇસ ડિક્ટેશન વાપરો.', 'Browser ka microphone available nahi hai. Type karein ya device dictation use karein.')}
                  </p>
                  {speech.recognitionAvailable && speech.micMessage && <p className="notice" role="status">{speech.micMessage}</p>}
                  {inputNote && <p className="notice" role="status">{inputNote}</p>}
                </form>
              )}

              {!stepTitle && (
                <details className="quick-prompts">
                  <summary>{t('Need an example? Tap here', 'उदाहरण चाहिए? यहाँ दबाएँ', 'ઉદાહરણ જોઈએ? અહીં દબાવો', 'Udaharan chahiye? Yahan dabayein')}</summary>
                  <div className="prompt-grid">
                    {examples.map((sentence, index) => {
                      const Icon = [Pill, Users, Wallet][index]
                      return <button className="prompt-button" type="button" key={sentence} onClick={() => prefill(sentence)}>
                        <span className={`prompt-icon prompt-icon--${index}`}><Icon size={20} aria-hidden="true" /></span>
                        <span>{sentence}</span><ArrowUpRight size={19} aria-hidden="true" />
                      </button>
                    })}
                  </div>
                </details>
              )}
            </div>

            <div className="wallet-column">
              <section className="balance-card" aria-labelledby="wallet-title">
                <div className="balance-top">
                  <span className="wallet-icon"><Wallet size={22} aria-hidden="true" /></span>
                  <h2 id="wallet-title">{inPractice ? practiceLabel : t('Simulated wallet', 'सिम्युलेटेड वॉलेट', 'સિમ્યુલેટેડ વૉલેટ')}</h2>
                </div>
                <div className="balance-caption">{t('Available balance', 'उपलब्ध बैलेंस', 'ઉપલબ્ધ બેલેન્સ')}</div>
                <p className="balance-value">{money(account.balance, language)}</p>
                <div className="balance-actions">
                  <button className="button wallet-button" type="button" onClick={startScan} disabled={interrupted || !inactive(phase)}><QrCode size={20} aria-hidden="true" />{scanLabel}</button>
                  <button className="button wallet-button" type="button" onClick={() => prefill(examples[2])} disabled={interrupted || !inactive(phase)}><ArrowDownLeft size={20} aria-hidden="true" />{balanceLabel}</button>
                </div>
              </section>
              <section className="panel activity-card" aria-labelledby="recent-heading">
                <div className="activity-header"><h2 id="recent-heading">{t('Recent activity', 'हाल की गतिविधि', 'તાજેતરની પ્રવૃત્તિ')}</h2>
                  <button className="text-button" type="button" onClick={() => changePage('activity')}>{t('View all', 'सब देखें', 'બધું જુઓ')} <ArrowRight size={17} aria-hidden="true" /></button>
                </div>
                <WalletActivity transactions={account.ledger.slice(-3)} language={language} />
              </section>
            </div>
          </div>
          </>
        )}

        {page === 'activity' && (
          <section className="panel wide-panel" aria-label={titles.activity}>
            <h2>{inPractice ? practiceLabel : simulation}</h2>
            <WalletActivity transactions={account.ledger} language={language} />
          </section>
        )}

        {page === 'practice' && (
          <>
            {(interrupted || !inactive(phase)) && <p className="notice">{t('Resume or discard your current draft before changing accounts.', 'खाता बदलने से पहले मौजूदा ड्राफ्ट जारी रखें या छोड़ें।', 'ખાતું બદલતાં પહેલાં હાલનો ડ્રાફ્ટ ચાલુ રાખો અથવા કાઢી નાખો.')} <button className="text-button" type="button" onClick={() => changePage('assistant')}>{nav[0].label}</button></p>}
            <div className="practice-grid">
              {scenarios.map((item, index) => {
                const Icon = [Pill, Users, Wallet, ShieldCheck][index]
                const count = state.practiceCompletions[item.id]
                return (
                  <article className="panel practice-card" key={item.id}>
                    <span className="section-icon"><Icon size={24} aria-hidden="true" /></span>
                    <h2>{item.title}</h2><p>{item.description}</p>
                    {count > 0 && <p className="practice-count">{t(`${count} completed`, `${count} बार पूरा किया`, `${count} વાર પૂરું કર્યું`, `${count} baar poora kiya`)}</p>}
                    <button className="button primary-button" type="button" disabled={interrupted || !inactive(phase)} onClick={() => startPractice(item)}>
                      {t('Start practice', 'अभ्यास शुरू करें', 'અભ્યાસ શરૂ કરો')}<ArrowRight aria-hidden="true" size={19} />
                    </button>
                  </article>
                )
              })}
            </div>
            {inPractice && <button className="button secondary-button return-button" type="button" disabled={interrupted || !inactive(phase)} onClick={leavePractice}><ArrowLeft aria-hidden="true" size={19} />{t('Return to main account', 'मुख्य खाते पर लौटें', 'મુખ્ય ખાતા પર પાછા જાઓ', 'Main account par lautein')}</button>}
          </>
        )}

        {page === 'settings' && (
          <div className="settings-grid">
            <section className="panel settings-group">
              <h2>{t('Guidance mode', 'मार्गदर्शन मोड', 'માર્ગદર્શન મોડ')}</h2>
              {([
                ['beginner', t('Beginner', 'शुरुआती', 'શરૂઆત'), t('Step-by-step prompts and examples.', 'हर कदम के संकेत और उदाहरण।', 'દરેક પગલાં માટે માર્ગદર્શન અને ઉદાહરણો.')],
                ['visual', t('Visual Assistance', 'दृष्टि सहायता', 'દૃષ્ટિ સહાય'), t('Spoken guidance and stronger contrast.', 'आवाज़ में मार्गदर्शन और ज़्यादा कॉन्ट्रास्ट।', 'બોલીને માર્ગદર્શન અને વધુ કોન્ટ્રાસ્ટ.')],
                ['motor', t('Motor Accessibility', 'शारीरिक सुगमता', 'શારીરિક સુલભતા'), t('Larger controls, fewer prompts and vibration when supported.', 'बड़े कंट्रोल, कम संकेत और उपलब्ध होने पर कंपन।', 'મોટાં નિયંત્રણો, ઓછાં સૂચનો અને ઉપલબ્ધ હોય ત્યાં વાઇબ્રેશન.')],
                ['independent', t('Independent', 'स्वतंत्र', 'સ્વતંત્ર'), t('Shorter prompts for familiar tasks.', 'जाने-पहचाने कामों के लिए छोटे संकेत।', 'પરિચિત કામ માટે ટૂંકી સૂચનાઓ.')],
              ] as const).map(([mode, label, description]) => (
                <button className="button setting-option" type="button" aria-pressed={preferences.mode === mode} key={mode} onClick={() => changePreference('mode', mode)}>
                  <span className="option-content"><strong>{label}</strong><small>{description}</small></span>
                  {preferences.mode === mode && <Check size={22} aria-hidden="true" />}
                </button>
              ))}
            </section>
            <section className="panel settings-group">
              <h2>{t('Display & speech', 'डिस्प्ले और आवाज़', 'દેખાવ અને અવાજ')}</h2>
              <button className="button setting-option" type="button" disabled={interrupted || !inactive(phase)} onClick={() => { if (phase !== 'idle') reset(); setMobileStarted(true); setPage('assistant'); setTourStep(0) }}><span>{t('Show payment guide', 'भुगतान गाइड दिखाएँ', 'ચુકવણી માર્ગદર્શિકા બતાવો', 'Payment guide dikhayein')}</span><ArrowRight size={20} aria-hidden="true" /></button>
              <label className="setting-option" htmlFor="settings-language"><span>{languageLabel}</span>{languageSelect('settings-language')}</label>
              <label className="setting-option" htmlFor="text-size"><span>{t('Text size', 'अक्षर का आकार', 'અક્ષરનું કદ')}</span>
                <select id="text-size" value={preferences.textSize} onChange={(event) => changePreference('textSize', event.target.value as TextSize)}>
                  <option value="standard">{t('Standard', 'सामान्य', 'સામાન્ય')}</option>
                  <option value="large">{t('Large', 'बड़ा', 'મોટું')}</option>
                  <option value="larger">{t('Extra large', 'बहुत बड़ा', 'વધુ મોટું')}</option>
                </select>
              </label>
              <button className="button setting-option" type="button" aria-pressed={preferences.highContrast} onClick={() => changePreference('highContrast', !preferences.highContrast)}>
                <span>{t('High contrast', 'ज़्यादा कॉन्ट्रास्ट', 'વધુ કોન્ટ્રાસ્ટ')}</span>{preferences.highContrast && <Check size={22} aria-hidden="true" />}
              </button>
              <button className="button setting-option" type="button" aria-pressed={preferences.darkMode} onClick={() => changePreference('darkMode', !preferences.darkMode)}>
                <span className="option-content"><strong>{t('Dark mode', 'डार्क मोड', 'ડાર્ક મોડ')}</strong><small>{t('Use a dark background.', 'गहरे रंग की पृष्ठभूमि इस्तेमाल करें।', 'ઘેરા રંગની પૃષ્ઠભૂમિ વાપરો.', 'Gehra background istemaal karein.')}</small></span>{preferences.darkMode && <Check size={22} aria-hidden="true" />}
              </button>
              <button className="button setting-option" type="button" aria-pressed={preferences.privateMode} onClick={() => changePreference('privateMode', !preferences.privateMode)}>
                <span className="option-content"><strong>{privacyLabel}</strong><small>{t('Keep spoken amounts private.', 'आवाज़ में राशि छिपाएँ।', 'બોલાતી રકમ ખાનગી રાખો.', 'Rakam awaaz mein nahi boli jayegi.')}</small></span>
                {preferences.privateMode && <Check size={22} aria-hidden="true" />}
              </button>
            </section>
            <WisprSettings language={language} token={wisprToken} onTokenChange={setWisprToken} />
          </div>
        )}

        {page === 'help' && (
          <section className="panel wide-panel" aria-labelledby="safety-heading">
            <h2 id="safety-heading">IntentShield</h2>
            <ul>
              <li>{t('Before you approve a demo payment, check who will get the money and how much.', 'डेमो भुगतान से पहले देखें कि किसे और कितने पैसे भेजे जा रहे हैं।', 'ડેમો ચુકવણી પહેલાં જુઓ કે કોને અને કેટલા પૈસા મોકલવાના છે.', 'Demo payment approve karne se pehle dekhein ki kise aur kitne paise jayenge.')}</li>
              <li>{t('A QR sent for a refund can actually ask you to pay. IntentShield checks which way the money would go, who it’s for and how much.', 'रिफंड के नाम पर भेजा QR आपसे पैसे भी माँग सकता है। IntentShield देखता है कि पैसे आएँगे या जाएँगे, किसे जाएँगे और कितने।', 'રિફંડ માટે મોકલેલો QR તમારી પાસે પૈસા પણ માગી શકે છે. IntentShield ચકાસે છે કે પૈસા આવશે કે જશે, કોને અને કેટલા.', 'Refund ke naam par bheja QR aapse paise maang sakta hai. IntentShield dekhta hai paise aayenge ya jayenge, kise jayenge aur kitne.')}</li>
              <li>{t('If you see a warning, check the details yourself. If you’re unsure, cancel.', 'चेतावनी दिखे तो अपने स्तर पर जानकारी जाँचें। शक हो तो रद्द करें।', 'ચેતવણી દેખાય તો વિગતો જાતે ચકાસો. શંકા હોય તો રદ કરો.', 'Warning dikhe to details khud check karein. Shak ho to cancel karein.')}</li>
              <li>{t('This demo uses made-up money and contacts. Keep your real PIN and bank details private.', 'इस डेमो में पैसे और संपर्क काल्पनिक हैं। अपना असली पिन और बैंक की जानकारी निजी रखें।', 'આ ડેમોમાં પૈસા અને સંપર્કો કાલ્પનિક છે. તમારો સાચો PIN અને બેંકની વિગતો ખાનગી રાખો.', 'Demo ke paise aur contacts nakli hain. Apna asli PIN aur bank details private rakhein.')}</li>
            </ul>
            <button className="button secondary-button" type="button" onClick={() => changePage('assistant')}><ArrowLeft size={19} aria-hidden="true" />{nav[0].label}</button>
          </section>
        )}

        <footer className="app-footer">
          <span><ShieldCheck size={18} aria-hidden="true" />{t('Simulation only. No real money moves.', 'केवल सिम्युलेशन। असली पैसे का लेनदेन नहीं होता।', 'ફક્ત સિમ્યુલેશન. વાસ્તવિક પૈસાની લેવડદેવડ થતી નથી.')}</span>
          {page !== 'help' && <button className="text-button" type="button" onClick={() => changePage('help')}>{helpLabel}<ArrowUpRight size={16} aria-hidden="true" /></button>}
        </footer>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{page === 'assistant' ? (preferences.privateMode ? privateSpokenStep : spokenStep) : ''}</div>
        {page === 'assistant' && speech.voiceMessage && <div className="notice media-status" role="status">{speech.voiceMessage}</div>}
      </main>
      <nav className="mobile-nav" aria-label={t('Mobile navigation', 'मोबाइल नेविगेशन', 'મોબાઇલ નેવિગેશન')}>{navButtons}</nav>
      {tourVisible && tourStep !== null && <section className="tour-card" aria-label={t('Payment guide', 'भुगतान गाइड', 'ચુકવણી માર્ગદર્શિકા', 'Payment guide')}>
        <p className="tour-count" aria-live="polite">{tourStep + 1} / {tourSteps.length}</p>
        <p className="tour-text" aria-live="polite">{tourSteps[tourStep].text}</p>
        <div className="tour-actions">
          <button className="button text-button" type="button" onClick={closeTour}>{t('Skip guide', 'गाइड छोड़ें', 'માર્ગદર્શિકા છોડો', 'Guide chhodein')}</button>
          {tourStep > 0 && <button className="button secondary-button" type="button" onClick={() => setTourStep(tourStep - 1)}>{t('Back', 'पीछे', 'પાછળ', 'Peechhe')}</button>}
          <button className="button primary-button" type="button" onClick={() => tourStep === tourSteps.length - 1 ? closeTour() : setTourStep(tourStep + 1)}>{tourStep === tourSteps.length - 1 ? t('Done', 'पूरा हुआ', 'પૂર્ણ', 'Ho gaya') : t('Next', 'आगे', 'આગળ', 'Aage')}</button>
        </div>
      </section>}
    </div>
  )
}
