export type Language = 'en' | 'hi' | 'gu' | 'hinglish'
export type IntentAction = 'send' | 'receive' | 'balance' | 'correct' | 'confirm' | 'cancel' | 'unknown'

export interface ParsedIntent {
  action: IntentAction
  recipientRef: string | null
  amount: number | null
  currency: 'INR'
  purpose: string | null
  language: Language
  ambiguity: string[]
  confidence: number
  recurring: boolean
  explicitCorrection?: true
}

export interface LanguagePack {
  send: RegExp
  receive: RegExp
  balance: RegExp
  correction: RegExp
  confirm: RegExp
  cancel: RegExp
}

function phrase(pattern: string): RegExp {
  return new RegExp('(?<![\\p{L}\\p{M}\\p{N}])(?:' + pattern + ')(?![\\p{L}\\p{M}\\p{N}])', 'u')
}

export const languagePacks: Record<Language, LanguagePack> = {
  en: {
    send: /^(?:(?:please|can you|could you|i want to|i need to)\s+)*(?:send|pay|transfer)(?!\w)/u,
    receive: /^(?:(?:please|can i|i want to|i need to|i am getting|i'm getting|get|claim)\s+)*(?:receive|refund|collect)(?!\w)/u,
    balance: /^(?:(?:what is|what's|show|check|how much is|tell me|please)\s+)*(?:me\s+)?(?:my\s+)?(?:account\s+)?balance(?:\s+please)?$/u,
    correction: /^(?:actually(?:\s+make it)?|(?:change|set) (?:the amount|it) to|make it|i meant|no[,\s]+(?:make it|change it to|actually))(?=$|[,\s])/u,
    confirm: /^(?:yes|yes please|confirm|correct|that's correct|that is correct|okay|ok)$/u,
    cancel: /^(?:cancel|stop|abort|never mind|no|don't (?:pay|send|transfer)|do not (?:pay|send|transfer))(?=$|[\s,])/u,
  },
  hi: {
    send: phrase('भेज(?:ो|ना|ें|ि[एये]| दो| दीजिए)|ट्रांसफर (?:करो|करें)|भुगतान (?:करो|करें)'),
    receive: phrase('पाना है|प्राप्त (?:करो|करें|करना है)|रिफंड (?:पाना है|चाहिए|लेना है)'),
    balance: phrase('बैलेंस|शेष राशि'),
    correction: /^(?:असल में|बदलकर|मेरा मतलब|नहीं|नही)(?=$|[,\s])/u,
    confirm: /^(?:हाँ|हां|हा|जी हाँ|जी हां|सही है|ठीक है)$/u,
    cancel: phrase('रद्द (?:करो|करें|कर दो)|मत भेजो|रुको'),
  },
  gu: {
    send: phrase('મોકલ(?:ો|વા છે|ી દો)|મોકલવું છે|ચૂકવો|ટ્રાન્સફર કરો|mokal(?:o|va (?:chhe|che)|i do)|mokl(?:o|va (?:chhe|che))|chukavo'),
    receive: phrase('મેળવ(?:ો|વું છે)|રિફંડ (?:જોઈએ|લેવું છે)|refund (?:joie|joiye|levu chhe)'),
    balance: phrase('બેલેન્સ|બાકી રકમ|balance (?:ketlu|batavo)'),
    correction: /^(?:ખરેખર|મારો મતલબ|નહીં|નહી|khar[eé]khar)(?=$|[,\s])/u,
    confirm: /^(?:હા|હાં|બરાબર|સાચું છે|barabar)$/u,
    cancel: phrase('રદ કરો|રોકો|મોકલશો નહીં|rad karo|roko'),
  },
  hinglish: {
    send: phrase('bhej(?:o|na(?: hai)?|iye|iye ga| do| dijiye)|transfer karo|pay karo|payment karo'),
    receive: phrase('refund (?:chahiye|lena hai|lo)|receive kar(?:o|na hai)|paane hain'),
    balance: phrase('balance (?:batao|dikhao|kitna hai|check karo)'),
    correction: /^(?:mera matlab|asal mein|nahin|nahi|badalkar)(?=$|[,\s])/u,
    confirm: /^(?:haan|han|ha|ji haan|theek hai|thik hai|sahi hai)$/u,
    cancel: phrase('cancel karo|band karo|mat bhejo|bhejo mat|nahi bhejna'),
  },
}

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[०-९૦-૯]/gu, char => String(char.charCodeAt(0) % 128 - 102))
    .replace(/[’‘]/gu, "'")
    .replace(/[‐‑‒–—−]/gu, '-')
    .replace(/(?<=[\u0a80-\u0aff])ને(?=\s|$)/gu, ' ને')
    .replace(/\s+/gu, ' ').trim()
}

function detectedLanguage(text: string, selected: Language): Language {
  if (/\p{Script=Gujarati}/u.test(text) || phrase('mokal\\p{L}*|mokl\\p{L}*|davawal[ao]|rad karo').test(text)) return 'gu'
  if (/\p{Script=Devanagari}/u.test(text)) return 'hi'
  if (phrase('bhej\\p{L}*|mere|mera|bete|nahin|nahi|karo|dedh|dhai|saade|sau|haan').test(text)) {
    return selected === 'hi' ? 'hi' : 'hinglish'
  }
  return selected
}

const numberWords = new Map<string, number>()
const entries: [number, string][] = [
  [0, 'zero shunya शून्य શૂન્ય'],
  [1, 'one ek एक એક'], [2, 'two do दो બે be'], [3, 'three teen tin तीन ત્રણ tran'],
  [4, 'four char chaar चार ચાર'], [5, 'five panch paanch पाँच पांच પાંચ'], [6, 'six cheh chhe छह छः છ'],
  [7, 'seven saat सात સાત'], [8, 'eight aath आठ આઠ'], [9, 'nine nau नौ નવ'],
  [10, 'ten das दस દસ'], [11, 'eleven gyarah ग्यारह અગિયાર'], [12, 'twelve barah बारह બાર'],
  [13, 'thirteen terah तेरह તેર'], [14, 'fourteen chaudah चौदह ચૌદ'],
  [15, 'fifteen pandrah पंद्रह पन्द्रह પંદર'], [16, 'sixteen solah सोलह સોળ'],
  [17, 'seventeen satrah सत्रह સત્તર'], [18, 'eighteen atharah अठारह અઢાર'],
  [19, 'nineteen unnis उन्नीस ઓગણીસ'], [20, 'twenty bees bis बीस વીસ'],
  [21, 'ikkis ikkees इक्कीस એકવીસ'], [22, 'bais baais बाईस બાવીસ'],
  [23, 'teis तेईस તેવીસ'], [24, 'chaubis चौबीस ચોવીસ'], [25, 'pachis pachchis पच्चीस પચીસ'],
  [26, 'chhabbis छब्बीस છવ્વીસ'], [27, 'sattais सत्ताईस સત્તાવીસ'],
  [28, 'atthais अट्ठाईस અઠ્ઠાવીસ'], [29, 'untis उनतीस ઓગણત્રીસ'],
  [30, 'thirty tees tis तीस ત્રીસ'], [35, 'paintis पैंतीस પાંત્રીસ'],
  [40, 'forty chalis chaalis चालीस ચાલીસ'], [45, 'paintalis पैंतालीस પિસ્તાળીસ'],
  [50, 'fifty pachas पचास પચાસ'], [55, 'pachpan पचपन પંચાવન'],
  [60, 'sixty saath साठ સાઠ'], [65, 'painsath पैंसठ પાંસઠ'],
  [70, 'seventy sattar सत्तर સિત્તેર'], [75, 'pachattar पचहत्तर પંચોતેર'],
  [80, 'eighty assi अस्सी એંસી'], [85, 'pachasi पचासी પંચ્યાસી'],
  [90, 'ninety nabbe नब्बे નેવું'], [95, 'pachanve पचानवे પંચાણું'],
  [150, 'dedhsau डेढ़सौ डेढसौ દોઢસો dodhso'],
  [250, 'dhaisau ढाईसौ અઢીસો adhaiso adhisau adhiso'],
  [100, 'ekso એકસો'], [200, 'beso બસો બેસો'], [300, 'transo ત્રણસો'],
  [400, 'charso ચારસો'], [500, 'panchso પાંચસો'], [600, 'chhaso છસો'],
  [700, 'satso સાતસો'], [800, 'aathso આઠસો'], [900, 'navso નવસો'],
]
for (const [number, words] of entries) {
  for (const word of words.split(' ')) numberWords.set(word, number)
}

const scales: Record<string, number> = {
  hundred: 100, sau: 100, so: 100, 'सौ': 100, 'સો': 100,
  thousand: 1_000, hazar: 1_000, hazaar: 1_000, 'हजार': 1_000, 'हज़ार': 1_000, 'હજાર': 1_000,
  lakh: 100_000, lac: 100_000, 'लाख': 100_000, 'લાખ': 100_000,
  crore: 10_000_000, karod: 10_000_000, 'करोड़': 10_000_000, 'કરોડ': 10_000_000,
}
const fractions = new Map([
  ['dedh', 1.5], ['डेढ़', 1.5], ['डेढ', 1.5], ['દોઢ', 1.5], ['dodh', 1.5],
  ['dhai', 2.5], ['ढाई', 2.5], ['અઢી', 2.5], ['adhi', 2.5], ['adhai', 2.5],
])
const plusHalf = new Set(['saade', 'sadhe', 'sade', 'साढ़े', 'साढे', 'સાડા', 'saada'])
const supportedCurrency = phrase('inr|rs\\.?|rupees?|rupaye|rupiya|rupiye|रुपये|रुपए|रुपया|रुपयों|रू|રૂપિયા|રૂપિયો')
const unsupportedMoney = /[$€£¥﷼]|\b(?:usd|eur|gbp|dollars?|euros?|pounds?|yen|paise|paisa|million|billions?|trillions?)\b|पैसे|पैसा|પૈસા/u
const currencyOrJoiner = /^(?:₹|inr|rs|rupees?|rupaye|rupiya|rupiye|रुपये|रुपए|रुपया|रुपयों|रू|રૂપિયા|રૂપિયો)$/u
const connector = /^(?:and|aur|और|અને)$/u
const alternative = /^(?:or|ya|या|કે|અથવા|to)$/u
const decimal = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/u
const tokenPattern = /[+\-]?(?:\d+(?:[.,:/-]\d+)*|\.\d+)(?:e[+-]?\d+)?(?:[\p{L}\p{M}]+)?|[\p{L}\p{M}]+|[₹+*/]/gu

interface MoneyMatch {
  start: number
  end: number
  value: number | null
}

function wordAmount(words: string[]): number | null {
  let total = 0
  let group = 0
  let lastScale = Infinity
  let previous = 0
  let addHalf = false
  for (const word of words) {
    if (plusHalf.has(word)) {
      if (group || addHalf) return null
      addHalf = true
      continue
    }
    const scale = Object.hasOwn(scales, word) ? scales[word] : undefined
    if (scale !== undefined) {
      if (scale >= lastScale || addHalf) return null
      if (scale === 100) {
        if (group > 99) return null
        group = (group || 1) * scale
        previous = 0
        continue
      }
      total += (group || 1) * scale
      group = 0
      previous = 0
      lastScale = scale
      continue
    }
    const value = numberWords.get(word) ?? fractions.get(word) ?? (/^\d+$/u.test(word) ? Number(word) : undefined)
    if (value === undefined || (previous && !(previous >= 20 && previous <= 90 && previous % 10 === 0 && value < 10))) return null
    group += value + Number(addHalf) / 2
    previous = value
    addHalf = false
  }
  return addHalf ? null : total + group
}

function findMoney(text: string): MoneyMatch[] {
  const tokens = [...text.matchAll(tokenPattern)]
  const containsNumber = (word: string) =>
    /\d/u.test(word) || numberWords.has(word) || fractions.has(word) || plusHalf.has(word) || Object.hasOwn(scales, word)
  const matches: MoneyMatch[] = []
  for (let index = 0; index < tokens.length; index++) {
    const first = tokens[index]
    if (!containsNumber(first[0])) continue
    const words = [first[0]]
    let last = first
    while (index + 1 < tokens.length) {
      const next = tokens[index + 1]
      const nextNext = tokens[index + 2]
      const currentEnd = last.index + last[0].length
      if (connector.test(next[0]) && nextNext && containsNumber(nextNext[0])) {
        const current = wordAmount(words)
        const following = numberWords.get(nextNext[0]) ?? Number(nextNext[0])
        if (current !== null && current >= 100 && current % 100 === 0 && following > 0 && following < 100) {
          last = next
          index++
          continue
        }
      }
      if (!containsNumber(next[0]) || !/^(?:\s+|-)?$/u.test(text.slice(currentEnd, next.index))) break
      words.push(next[0])
      last = next
      index++
    }
    const word = words[0]
    let value = words.length === 1 && decimal.test(word) ? Number(word.replaceAll(',', '')) : wordAmount(words)
    if (value !== null && (!Number.isSafeInteger(Math.round(value * 100)) || value <= 0 || Math.round(value * 100) / 100 !== value)) value = null
    if (/(?:^|[\s₹])(?:-|minus|negative|ऋण|માઇનસ)\s*$/u.test(text.slice(0, first.index))) value = null
    matches.push({ start: first.index, end: last.index + last[0].length, value })
  }
  return matches
}

const recurringPattern = phrase('every (?:day|week|month|year)|each (?:day|week|month|year)|recurring|autopay|daily|weekly|monthly|yearly|हर (?:दिन|हफ्ते|महीने|साल)|દર (?:રોજ|અઠવાડિયે|મહિને|વર્ષે)|har (?:din|hafte|mahine|saal)|dar (?:roj|mahine)')
const purposePattern = phrase('for')
const medicinePurpose = phrase('(?:दवा|दवाई) के लिए|dava ke liye|dawai ke liye|દવા માટે|dava mate')
const relation = phrase('mere bete|mera beta|मेरे बेटे|मेरा बेटा|મારા દીકરા|મારો દીકરો')
const pharmacy = phrase('davawal[ao]|dawaiwal[ao]|दवाईवाला|दवावाला|દવાવાળા|દવાવાળો|pharmacist|pharmacy')
const medicine = phrase('medicine|medicines|medication|dava|dawai|दवा|दवाई|દવા')
const refund = phrase('refund|रिफंड|रिफण्ड|રિફંડ')
const recipientMarker = phrase('to|ko|को|ne|ને')
const englishRecipient = /(?<!\S)to(?=\s+(?:[\p{L}\p{M}]|[\p{L}\d._-]+@))/u
const recipientAfterPurpose = /(?<!\S)to(?=\s+(?!(?:a|an|the)\s)(?:[\p{L}\p{M}]|[\p{L}\d._-]+@))/u
const filler = /^(?:(?:please|mare|mane|krupa karine|मुझे|कृपया|મારે|મને|it|itna|utna|इतना|ઉતલા|એટલા|the amount|the|the money|my money|paise|paisa|पैसे|પૈસા|₹)(?=$|[\s,.!?।])[\s,.!?।]*)+/u
const missAmountTerms = phrase('amount|इतना|itna|એટલા|telia')
const amountRange = /(?<!\d)\d+\s*(?:-|\.\.)\s*\d+(?!\d)/u
const splitCorrection = phrase('instead of|but not|not|के बजाय|की जगह|ki jagah|ni jagyae|ના બદલે')
const uncertainty = /^(?:how|what if|do i|should i|whether|why|when|yes but|yeah but)\b/u

export function parseIntent(input: string, selectedLanguage: Language): ParsedIntent {
  const text = normalize(input).replace(/[\s.!?।]+$/u, '')
  const language = detectedLanguage(text, selectedLanguage)
  const packs = [...new Set([languagePacks[language], ...Object.values(languagePacks)])]
  const intent: ParsedIntent = {
    action: 'unknown', recipientRef: null, amount: null, currency: 'INR',
    purpose: null, language, ambiguity: [], confidence: 0, recurring: false,
  }
  if (!text || uncertainty.test(text)) return intent

  if (packs.some(pack => pack.confirm.test(text))) return { ...intent, action: 'confirm', confidence: 1 }

  const correction = packs.map(pack => pack.correction.exec(text)).find(Boolean)
  if (!correction && packs.some(pack => pack.cancel.test(text))) return { ...intent, action: 'cancel', confidence: 1 }
  if (correction) intent.explicitCorrection = true

  let command = correction
    ? text.slice(correction[0].length).replace(/^[,\s]+/u, '').split(splitCorrection)[0].trim()
    : text
  const sending = packs.map(pack => pack.send.exec(command)).find(Boolean)
  const receiving = packs.map(pack => pack.receive.exec(command)).find(Boolean)
  if (sending && receiving) return { ...intent, ambiguity: ['ambiguous_action'] }

  if (!correction && !sending && !receiving && packs.some(pack => pack.balance.test(command))) {
    return { ...intent, action: 'balance', confidence: 1 }
  }
  const actionPhrase = sending ?? receiving
  if (actionPhrase) {
    command = command.slice(0, actionPhrase.index) + ' ' + command.slice(actionPhrase.index + actionPhrase[0].length)
  }
  const purposeMatch = purposePattern.exec(command)
  let explicitPurpose = ''
  if (medicinePurpose.test(command)) {
    explicitPurpose = 'medicine'
    command = command.replace(medicinePurpose, ' ')
  } else if (purposeMatch) {
    const beforePurpose = command.slice(0, purposeMatch.index)
    const afterFor = command.slice(purposeMatch.index + purposeMatch[0].length)
    // shortcut: article-led destinations stay in the purpose, use contact-aware clarification for more ambiguous phrasing.
    const trailingRecipient = (sending || correction) && !receiving && !recipientMarker.test(beforePurpose)
      ? recipientAfterPurpose.exec(afterFor) : null
    explicitPurpose = afterFor.slice(0, trailingRecipient?.index).trim()
    command = trailingRecipient ? beforePurpose + afterFor.slice(trailingRecipient.index) : beforePurpose
  }

  command = command.replace(/(?<=\d)(?=(?:inr|rs|rupees?|rupaye|rupiya)(?![\p{L}\p{M}]))/gu, ' ')
  const recipientStart = sending || correction ? englishRecipient.exec(command)?.index ?? command.length : command.length
  const matches = findMoney(command).filter(match => match.start < recipientStart ||
    /₹\s*$/u.test(command.slice(recipientStart, match.start)) || supportedCurrency.exec(command.slice(match.end).trimStart())?.index === 0)
  const matchCount = matches.length
  const moneyStripped = matches.reduceRight((rest, match) => rest.slice(0, match.start) + ' ' + rest.slice(match.end), command)
  const withoutCurrency = moneyStripped.replace(new RegExp(supportedCurrency.source, 'gu'), ' ').replaceAll('₹', ' ').trim()

  if (receiving) {
    intent.action = 'receive'
  } else if (correction || (!sending && matchCount > 0 && /^[\s,.!?।]*$/u.test(withoutCurrency.replace(alternative, '')))) {
    intent.action = 'correct'
  } else if (sending) {
    intent.action = 'send'
  } else {
    return intent
  }

  const ambiguities = intent.ambiguity
  if (unsupportedMoney.test(command)) {
    ambiguities.push('invalid_amount')
  } else if (amountRange.test(command.slice(0, recipientStart)) || matchCount > 1) {
    ambiguities.push('ambiguous_amount')
  } else if (matchCount === 1) {
    const candidate = matches[0]
    const following = command.slice(candidate.end).trim().split(/\s+/u)[0]
    if (candidate.value === null || ['+', '*', '/', '%'].some(symbol => command.includes(symbol)) ||
      (/\d[.\-]$/u.test(command.slice(0, candidate.end + 1)) && following && !currencyOrJoiner.test(following))) {
      ambiguities.push('invalid_amount')
    } else {
      intent.amount = candidate.value
    }
  } else if (intent.action === 'send' || (intent.action === 'correct' && missAmountTerms.test(text))) {
    ambiguities.push('missing_amount')
  }

  intent.recurring = recurringPattern.test(text)
  intent.purpose = explicitPurpose || (refund.test(text) ? 'refund' : pharmacy.test(text) || medicine.test(text) ? 'medicine' : null)

  if (intent.action !== 'receive') {
    const remaining = withoutCurrency.replace(recurringPattern, ' ').replace(/^[,\s]+|[,\s]+$/gu, '').replace(/\s+/gu, ' ')
    const marker = recipientMarker.exec(remaining)
    let recipient = marker
      ? remaining.slice(0, marker.index).trim()
      : remaining
    if (marker?.[0] === 'to') recipient = remaining.slice(marker.index + marker[0].length)
    recipient = recipient.trim().replace(filler, '').replace(/(?:\s+please)?[,.!?।]*$/u, '').trim()
    if (alternative.test(recipient) || connector.test(recipient) || /^(?:make|change|set|not|instead|of|karo|kar do|करो|कर दो|કરો)$/u.test(recipient)) recipient = ''
    if (ambiguities.includes('ambiguous_amount') || ambiguities.includes('invalid_amount')) {
      recipient = recipient.replace(/^(?:or|ya|and)\s+|\s+(?:or|ya|and)$/gu, '').trim()
    }
    if (recipient) {
      intent.recipientRef = relation.test(recipient) && recipient.replace(relation, '').trim() === '' ? 'my son'
        : pharmacy.test(recipient) && recipient.replace(pharmacy, '').trim() === '' ? 'pharmacist'
          : recipient
    } else if (intent.action === 'send') {
      ambiguities.push('missing_recipient')
    }
  }
  intent.confidence = ambiguities.length ? 0.5 : intent.action === 'correct' && !intent.amount && !intent.recipientRef ? 0 : 0.95
  return intent
}
