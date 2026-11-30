import { contacts, type Contact } from '../core/contacts'
import { compactTranscript } from '../core/compact'
import type { Payee, Transaction } from '../core/engine'
import type { Language } from '../core/parser'

export const languageNames = { en: 'English', hi: 'हिन्दी', gu: 'ગુજરાતી', hinglish: 'Hinglish' }
export const locales = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN', hinglish: 'hi-Latn-IN' }
export const languageStorageKey = 'vaanipay.language.v1'

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(languageNames, value)
}

export function decodeLanguagePreference(value: unknown): Language {
  if (isLanguage(value)) return value
  // Older versions stored the explicit choice and the last detected language together.
  const saved = value as { choice?: unknown; detected?: unknown } | null
  if (isLanguage(saved?.choice)) return saved.choice
  return isLanguage(saved?.detected) ? saved.detected : 'en'
}

export function local(language: Language) {
  return (en: string, hi: string, gu: string, hinglish = en) =>
    ({ en, hi, gu, hinglish })[language]
}

export function money(amount: number, language: Language) {
  return new Intl.NumberFormat(locales[language], {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

type Clarification = 'refund' | 'ambiguousRecipient' | 'pharmacist' | 'recipient' | 'intent' | 'ambiguousAmount' | 'amount'

export function paymentClarification(language: Language, kind: Clarification, transcript: string, amount: string) {
  const t = local(language)
  const recipientTitle = t('Who should receive it?', 'पैसे किसे भेजने हैं?', 'પૈસા કોને મોકલવા છે?', 'Paise kise bhejne hain?')
  const amountTitle = t('What is the amount?', 'राशि कितनी है?', 'રકમ કેટલી છે?', 'Kitne paise bhejne hain?')
  const guidance = {
    refund: [
      t('Check a refund QR', 'रिफंड QR जाँचें', 'રિફંડ QR ચકાસો', 'Refund ka QR check karein'),
      t('Scan the QR to see whether it would bring money in or send money out.', 'QR स्कैन करके देखें कि इससे पैसे आएँगे या आपके खाते से जाएँगे।', 'QR સ્કેન કરીને જુઓ કે પૈસા આવશે કે તમારા ખાતામાંથી જશે.', 'QR scan karke dekhiye ki paise aayenge ya aapke account se jayenge.'),
      'रिफंड का क्यू आर चेक करें। क्यू आर स्कैन करके देखें कि पैसे आएँगे या आपके अकाउंट से जाएँगे।',
    ],
    ambiguousRecipient: [
      recipientTitle,
      t('More than one saved contact matches. Pick the person you meant.', 'एक से ज़्यादा संपर्क मेल खाते हैं। सही व्यक्ति चुनें।', 'એકથી વધુ સાચવેલા સંપર્કો મેળ ખાય છે. યોગ્ય વ્યક્તિ પસંદ કરો.', 'Ek se zyada saved contacts mile. Sahi contact select kijiye.'),
      'पैसे किसे भेजने हैं? एक से ज़्यादा सेव किए हुए कॉन्टैक्ट मिले। सही व्यक्ति चुनें।',
    ],
    pharmacist: [
      recipientTitle,
      t('Choose your saved pharmacist or scan their QR.', 'अपने दवा वाले का संपर्क चुनें या उनका QR स्कैन करें।', 'સાચવેલા દવાવાળાને પસંદ કરો અથવા તેમનો QR સ્કેન કરો.', 'Dava wale ka saved contact select kijiye, ya unka QR scan kijiye.'),
      'पैसे किसे भेजने हैं? अपने दवा वाले का संपर्क चुनें या उनका क्यू आर स्कैन करें।',
    ],
    recipient: [
      recipientTitle,
      t('Choose a saved contact, enter a name, or scan their QR.', 'संपर्क चुनें, नाम लिखें या उनका QR स्कैन करें।', 'સાચવેલો સંપર્ક પસંદ કરો, નામ દાખલ કરો અથવા તેમનો QR સ્કેન કરો.', 'Saved contact select kijiye, naam likhiye, ya unka QR scan kijiye.'),
      'पैसे किसे भेजने हैं? सेव किया हुआ संपर्क चुनें, नाम लिखें, या उनका क्यू आर स्कैन करें।',
    ],
    intent: [
      t('Tell me what you want to do', 'बताएँ कि आपको क्या करना है', 'તમે શું કરવા માંગો છો તે કહો', 'Batayein ki aap kya karna chahte hain'),
      t('Tell me who to pay and how much, or ask for your balance.', 'बताएँ कि किसे और कितने पैसे भेजने हैं, या अपना बैलेंस पूछें।', 'કોને અને કેટલા પૈસા મોકલવા છે તે કહો, અથવા તમારું બેલેન્સ પૂછો.', 'Batayein kisko aur kitne paise bhejne hain, ya apna balance poochhein.'),
      'बताएँ कि आपको क्या करना है। किसे और कितने पैसे भेजने हैं, या अपना बैलेंस पूछें।',
    ],
    ambiguousAmount: [
      amountTitle,
      t('Enter one exact amount in rupees.', 'रुपयों में एक सही राशि लिखें।', 'રૂપિયામાં એક ચોક્કસ રકમ દાખલ કરો.', 'Rupees mein sirf ek sahi rakam likhein.'),
      'कितने पैसे भेजने हैं? रुपये में सिर्फ़ एक सही रक़म लिखें।',
    ],
    amount: [
      amountTitle,
      t('Enter the amount to send in rupees.', 'भेजने की राशि रुपयों में लिखें।', 'મોકલવાની રકમ રૂપિયામાં દાખલ કરો.', 'Bhejne ki rakam rupees mein likhein.'),
      'कितने पैसे भेजने हैं? भेजने की रक़म रुपये में लिखें।',
    ],
  }
  const [title, text, hinglishGuidance] = guidance[kind]
  const period = language === 'hi' ? '।' : '.'
  const sentence = (value: string, end = period) => /[.!?।॥…]$/u.test(value) ? value : value + end
  const spokenGuidance = [sentence(title), text].join(' ')
  const quoted = t('You said', 'आपने कहा', 'તમે કહ્યું', 'Aapne kaha')
  const amountLabel = t('Amount', 'रकम', 'રકમ', 'Rakam')
  const spoken = [
    spokenGuidance,
    transcript && sentence(quoted + ', ' + transcript),
    amount && sentence(amountLabel + ' ' + amount),
  ].filter(Boolean).join(' ')
  if (language === 'en') return { title, text, spoken, privateSpoken: spokenGuidance }
  const compactGuidance = language === 'hinglish' ? hinglishGuidance : spokenGuidance
  const compact = [
    compactGuidance,
    transcript && sentence((language === 'hinglish' ? 'आपने कहा' : quoted) + ', ' + compactTranscript(transcript, language === 'gu' ? 'gu' : 'hi'), language === 'gu' ? '.' : '।'),
    amount && sentence((language === 'hinglish' ? 'रक़म' : amountLabel) + ' ' + amount, language === 'gu' ? '.' : '।'),
  ].filter(Boolean).join(' ')
  return { title, text, spoken, privateSpoken: spokenGuidance, compact: { text: compact, privateText: compactGuidance } }
}

const contactPronunciations = new Map([
  ['rahul', { hi: 'राहुल', gu: 'રાહુલ' }],
  ['amit', { hi: 'अमित', gu: 'અમિત' }],
  ['keshav', { hi: 'केशव', gu: 'કેશવ', en: 'Kay-shuv' }],
  ['sharma-medical', { hi: 'शर्मा मेडिकल स्टोर', gu: 'શર્મા મેડિકલ સ્ટોર' }],
])

function spokenContact(payee: Payee | null | undefined, language: Language) {
  if (!payee) return ''
  const saved = contacts.some(contact => contact.id === payee.id && contact.name === payee.name && contact.upi === payee.address)
  const voice = language === 'hinglish' ? 'hi' : language
  return (saved && contactPronunciations.get(payee.id)?.[voice]) || payee.name
}

export function paymentReview(language: Language, payee: Payee | null | undefined, amount: string) {
  const t = local(language)
  const title = t('Review the payment', 'पैसे भेजने से पहले देख लें', 'પૈસા મોકલતાં પહેલાં ચકાસી લો', 'Payment ki details dekh lein')
  const message = (name: string, compact = false) => t(
    `You’re about to send ${amount} from your demo balance to ${name}. Does that look right?`,
    `आपके डेमो खाते से ${name} को ${amount} भेजने हैं। क्या यह सही है?`,
    `તમારા ડેમો ખાતામાંથી ${name}${compact ? ' ' : ''}ને ${amount} મોકલવાના છે. બરાબર છે?`,
    compact ? `आपके डेमो अकाउंट से ${name} को ${amount} भेजने हैं। सही है?`
      : `Aapke demo account se ${name} ko ${amount} bhejne hain. Sahi hai?`,
  )
  const privateMessage = (name: string, compact = false) => t(
    `This payment is for ${name}. Check the amount on screen. Does that look right?`,
    `पैसे ${name} को भेजने हैं। स्क्रीन पर रकम देख लें। क्या यह सही है?`,
    `પૈસા ${name}${compact ? ' ' : ''}ને મોકલવાના છે. સ્ક્રીન પર રકમ જોઈ લો. બરાબર છે?`,
    compact ? `पैसे ${name} को भेजने हैं। रक़म स्क्रीन पर देख लें। सही है?`
      : `Paise ${name} ko bhejne hain. Rakam screen par dekh lein. Sahi hai?`,
  )
  const name = payee?.name ?? ''
  const text = message(name)
  const privateText = privateMessage(name)
  const spoken = spokenContact(payee, language)
  if (language === 'en') return {
    title, text, privateText,
    spoken: spoken === name ? undefined : { text: message(spoken), privateText: privateMessage(spoken) },
    compact: { text: `${title}. ${message(spoken)}`, privateText: `${title}. ${privateMessage(spoken)}` },
  }
  const spokenTitle = language === 'hinglish' ? 'पेमेंट की डिटेल्स देख लें' : title
  return { title, text, privateText, compact: {
    text: `${spokenTitle}. ${message(spoken, true)}`,
    privateText: `${spokenTitle}. ${privateMessage(spoken, true)}`,
  } }
}

export function paymentCompletion(language: Language, { recipient, amount, id }: Pick<Transaction, 'recipient' | 'amount' | 'id'>) {
  const t = local(language)
  const title = t('Simulated payment complete', 'सिम्युलेटेड भुगतान पूरा हुआ', 'સિમ્યુલેટેડ ચુકવણી પૂર્ણ', 'Simulated payment poora hua')
  const total = money(amount, language)
  const { name } = recipient
  const text = t(
    `${total} sent to ${name}. Reference ${id}.`,
    `${name} को ${total} भेजे गए। संदर्भ ${id}।`,
    `${name}ને ${total} મોકલાયા. સંદર્ભ ${id}.`,
    `${name} ko ${total} bheje gaye. Reference ${id}.`,
  )
  const privateText = t(
    `Simulated payment sent to ${name}. Reference ${id}.`,
    `सिम्युलेटेड भुगतान ${name} को भेजा गया। संदर्भ ${id}।`,
    `સિમ્યુલેટેડ ચુકવણી ${name}ને મોકલાઈ. સંદર્ભ ${id}.`,
    `Simulated payment ${name} ko bheja gaya. Reference ${id}.`,
  )
  const spoken = spokenContact(recipient, language)
  if (language === 'en') return {
    title, text, privateText,
    spoken: spoken === name ? undefined : { text: text.replace(name, spoken), privateText: privateText.replace(name, spoken) },
    compact: { text: `${title}. ${total} sent to ${spoken}.`, privateText: `${title}. Sent to ${spoken}.` },
  }
  const spokenTitle = language === 'hinglish' ? 'सिम्युलेटेड पेमेंट पूरा हुआ' : title
  return { title, text, privateText, compact: {
    text: `${spokenTitle}. ${t('', `${spoken} को ${total} भेजे गए।`, `${spoken} ને ${total} મોકલાયા.`, `${spoken} को ${total} भेजे गए।`)}`,
    privateText: `${spokenTitle}. ${t('', `सिम्युलेटेड भुगतान ${spoken} को भेजा गया।`, `સિમ્યુલેટેડ ચુકવણી ${spoken} ને મોકલાઈ.`, `सिम्युलेटेड पेमेंट ${spoken} को भेजा गया।`)}`,
  } }
}

export function contactDescription(contact: Contact, language: Language) {
  const t = local(language)
  const descriptions: Record<string, string> = {
    rahul: t(contact.description, 'आपका बड़ा बेटा', 'તમારો મોટો દીકરો', 'Aapka bada beta'),
    amit: t(contact.description, 'आपका छोटा बेटा', 'તમારો નાનો દીકરો', 'Aapka chhota beta'),
    keshav: t(contact.description, 'परिवार का मित्र', 'પરિવારનો મિત્ર', 'Parivaar ka dost'),
    'sharma-medical': t(contact.description, 'आपके घर के पास की दवा की दुकान', 'તમારા ઘરની બાજુની દવાની દુકાન', 'Ghar ke paas ki dava ki dukaan'),
  }
  return descriptions[contact.id] ?? contact.description
}

export function prompts(language: Language) {
  const t = local(language)
  return [
    t('Send ₹250 to the pharmacist', 'दवा वाले को ₹250 भेजो', 'દવાવાળાને ₹250 મોકલો', 'Davawale ko ₹250 bhejo'),
    t('Send ₹500 to my son', 'मेरे बेटे को ₹500 भेजो', 'મારા દીકરાને ₹500 મોકલો', 'Mere bete ko ₹500 bhejo'),
    t('What is my balance?', 'मेरा बैलेंस कितना है?', 'મારું બેલેન્સ કેટલું છે?', 'Mera balance kitna hai?'),
  ]
}

export function shieldExplanation(id: string, fallback: string, language: Language) {
  const t = local(language)
  const messages: Record<string, string> = {
    direction: t('You asked to receive money, but this QR would send money from your account.', 'आपने पैसे पाने को कहा था। यह QR आपके खाते से पैसे भेजेगा।', 'તમે પૈસા મેળવવાનું કહ્યું હતું. આ QR તમારા ખાતામાંથી પૈસા મોકલશે.', 'Aap paise paana chahte the. Is QR se aapke account se paise jayenge.'),
    amount_mismatch: t('The draft amount and QR amount differ. Verify the intended amount before continuing.', 'बताई गई राशि और QR की राशि अलग हैं। आगे बढ़ने से पहले सही राशि जाँचें।', 'ડ્રાફ્ટની રકમ અને QRની રકમ અલગ છે. આગળ વધતાં પહેલાં સાચી રકમ ચકાસો.', 'Draft aur QR ki rakam alag hai. Aage badhne se pehle sahi rakam check karein.'),
    recipient_mismatch: t('The QR recipient differs from the recipient you chose. Verify who should receive the money.', 'QR का प्राप्तकर्ता आपके चुने हुए व्यक्ति से अलग है। सही प्राप्तकर्ता जाँचें।', 'QRનો પ્રાપ્તકર્તા તમારા પસંદ કરેલા વ્યક્તિથી અલગ છે. સાચો પ્રાપ્તકર્તા ચકાસો.', 'QR mein naam aapke chune hue contact se alag hai. Check karein ki paise kise bhejne hain.'),
    recipient_ambiguity: t('More than one recipient fits this request. Choose the intended contact.', 'एक से ज़्यादा प्राप्तकर्ता मेल खाते हैं। सही संपर्क चुनें।', 'એકથી વધુ પ્રાપ્તકર્તા મેળ ખાય છે. યોગ્ય સંપર્ક પસંદ કરો.', 'Ek se zyada contacts match hue. Sahi contact chunein.'),
    duplicate: t('This recipient received the same amount in the last ten minutes. Confirm again only if you meant to send it twice.', 'पिछले दस मिनट में यही राशि इस प्राप्तकर्ता को भेजी गई थी। दोबारा भेजना हो तभी पुष्टि करें।', 'છેલ્લી દસ મિનિટમાં આ પ્રાપ્તકર્તાને આટલી જ રકમ મોકલાઈ હતી. ફરી મોકલવી હોય તો જ પુષ્ટિ કરો.', 'Pichhle das minute mein isi contact ko itni hi rakam bheji gayi thi. Dobara bhejna ho tabhi confirm karein.'),
    frequency_mismatch: t('The QR and your request disagree about whether this payment repeats.', 'QR और आपके अनुरोध में भुगतान दोहराने की जानकारी अलग है।', 'QR અને તમારી વિનંતીમાં ચુકવણી ફરી થવા વિશે અલગ માહિતી છે.', 'QR aur aapki request mein farq hai ki payment ek baar hoga ya baar-baar.'),
    unknown_family_request: t('The request came from a number outside your contacts. Check with your family member on a known number before proceeding.', 'अनुरोध अनजान नंबर से आया है। आगे बढ़ने से पहले परिवार के सदस्य से उनके जाने-पहचाने नंबर पर बात करें।', 'વિનંતી અજાણ્યા નંબરથી આવી છે. આગળ વધતાં પહેલાં પરિવારના સભ્યને જાણીતા નંબર પર ફોન કરો.', 'Request anjaan number se aayi hai. Aage badhne se pehle apne family member ko unke jaane-pehchaane number par phone karein.'),
    unsupported_frequency: t('This simulator supports one-time payments only.', 'यह सिम्युलेटर केवल एक बार के भुगतान के लिए है।', 'આ સિમ્યુલેટરમાં માત્ર એક વખતની ચુકવણી થઈ શકે છે.', 'Is simulator mein payment sirf ek baar ho sakta hai.'),
  }
  return messages[id] ?? fallback
}
