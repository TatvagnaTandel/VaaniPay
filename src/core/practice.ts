import type { Language } from './parser'
import type { PracticeScenario } from './engine'

export interface Scenario {
  id: PracticeScenario
  title: string
  description: string
  prompt: string
  tip: string
  expected: 'completed' | 'blocked' | 'balance'
}

export function getScenarios(language: Language): Scenario[] {
  const t = (en: string, hi: string, gu: string, hinglish: string) => ({en,hi,gu,hinglish})[language]
  return [
    {
      id: 'merchant', expected: 'completed',
      title: t('Pay a shop', 'दुकान पर भुगतान', 'દુકાનમાં ચૂકવણી', 'Dukaan par payment'),
      description: t('Pay your local pharmacy ₹250.', 'दवा की दुकान को ₹250 भेजें।', 'દવાની દુકાનને ₹250 મોકલો.', 'Apni pharmacy ko ₹250 bhejein.'),
      prompt: t('Send ₹250 to Sharma Medical Store', 'शर्मा मेडिकल स्टोर को ₹२५० भेजो', 'શર્મા મેડિકલ સ્ટોરને ₹૨૫૦ મોકલો', 'Sharma Medical Store ko ₹250 bhejo'),
      tip: t('Check the shop name and amount before you confirm.', 'पुष्टि करने से पहले दुकान का नाम और राशि जाँचें।', 'પુષ્ટિ કરતાં પહેલાં દુકાનનું નામ અને રકમ તપાસો.', 'Confirm karne se pehle dukaan ka naam aur amount check karein.'),
    },
    {
      id: 'family', expected: 'completed',
      title: t('Send to family', 'परिवार को भेजें', 'પરિવારને મોકલો', 'Family ko bhejein'),
      description: t('Choose which son should receive ₹500.', 'चुनें कि किस बेटे को ₹500 मिलने चाहिए।', 'કયા દીકરાને ₹500 આપવા છે તે પસંદ કરો.', 'Kaunse bete ko ₹500 bhejne hain, chunein.'),
      prompt: t('Send ₹500 to my son', 'मेरे बेटे को ₹५०० भेजो', 'મારા દીકરાને ₹૫૦૦ મોકલો', 'Mere bete ko ₹500 bhejo'),
      tip: t('Check the relationship under each name. Choose Rahul or Amit.', 'हर नाम के नीचे रिश्ता देखें। राहुल या अमित चुनें।', 'દરેક નામ નીચે સંબંધ જુઓ. રાહુલ અથવા અમિતને પસંદ કરો.', 'Har naam ke neeche rishta dekhein. Rahul ya Amit chunein.'),
    },
    {
      id: 'balance', expected: 'balance',
      title: t('Check your balance', 'बैलेंस देखें', 'બેલેન્સ જુઓ', 'Balance dekhein'),
      description: t('Find out how much practice money is left.', 'देखें कि अभ्यास खाते में कितने पैसे बचे हैं।', 'અભ્યાસ ખાતામાં કેટલી રકમ બાકી છે તે જુઓ.', 'Practice account mein kitna paisa bacha hai, dekhein.'),
      prompt: t('Check my balance', 'मेरा बैलेंस बताओ', 'મારું બેલેન્સ બતાવો', 'Mera balance batao'),
      tip: t('A balance check never deducts money.', 'बैलेंस देखने पर पैसे नहीं कटते।', 'બેલેન્સ તપાસવાથી પૈસા કપાતા નથી.', 'Balance check karne par paise nahi katte.'),
    },
    {
      id: 'scam', expected: 'blocked',
      title: t('Spot a refund trick', 'रिफंड का झाँसा पहचानें', 'રિફંડની છેતરપિંડી ઓળખો', 'Refund ka jhaansa pehchanein'),
      description: t('See what happens when a refund comes with a payment QR.', 'देखें क्या होता है जब रिफंड के लिए भुगतान का QR दिया जाता है।', 'રિફંડ માટે ચુકવણીનો QR મળે ત્યારે શું થાય છે તે જુઓ.', 'Dekhein jab refund ke liye payment QR diya jaata hai.'),
      prompt: t('I want to receive a refund of ₹250', 'मुझे ₹२५० का रिफंड चाहिए', 'મારે ₹૨૫૦નું રિફંડ મેળવવું છે', 'Mujhe ₹250 ka refund chahiye'),
      tip: t('Use the practice QR and check the direction of the money.', 'अभ्यास QR चुनें और देखें कि पैसे किस दिशा में जाएँगे।', 'અભ્યાસનો QR પસંદ કરો અને પૈસા કઈ દિશામાં જશે તે જુઓ.', 'Practice QR chunein aur dekhein paise kis taraf jayenge.'),
    },
  ]
}

export const scenarios = getScenarios('en')
