import type { Contact } from '../core/contacts'
import type { Language } from '../core/parser'

export const languageNames = { en: 'English', hi: 'हिन्दी', gu: 'ગુજરાતી', hinglish: 'Hinglish' }
export const locales = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN', hinglish: 'en-IN' }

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
