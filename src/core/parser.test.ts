import { describe, expect, it } from 'vitest'
import { confirmAlias, resolveContacts } from './contacts'
import { parseIntent, type Language } from './parser'

describe('payment intent', () => {
  it('recognizes the Gujarati medicine request without assuming a specific pharmacist', () => {
    const intent = parseIntent('Mare davawala ne 250 rupiya mokalva chhe', 'en')
    expect(intent).toMatchObject({
      action: 'send', recipientRef: 'pharmacist', amount: 250, currency: 'INR',
      purpose: 'medicine', language: 'gu', ambiguity: [],
    })
    expect(resolveContacts(intent.recipientRef!)).toEqual([])
  })

  it.each<[string, Language, number]>([
    ['Rahul ko dedh sau bhejo', 'hinglish', 150],
    ['Rahul ko dhai sau bhejo', 'hi', 250],
    ['Rahul ko saade teen sau bhejo', 'hi', 350],
    ['Send five hundred and twenty-five to Rahul', 'en', 525],
    ['Send one lakh twenty-five thousand to Rahul', 'en', 125_000],
    ['केशव को २५० रुपये भेजो', 'hi', 250],
    ['केशव को साढ़े तीन सौ रुपये भेजो', 'hi', 350],
    ['કેશવને અઢીસો રૂપિયા મોકલો', 'gu', 250],
    ['કેશવને ૫૦૦.૫૦ રૂપિયા મોકલો', 'gu', 500.5],
    ['કેશવને પાંચસો રૂપિયા મોકલો', 'gu', 500],
    ['Send ₹1,25,000 to Rahul', 'en', 125_000],
  ])('recognizes the amount in %s', (input, language, amount) => {
    expect(parseIntent(input, language)).toMatchObject({ action: 'send', amount, ambiguity: [] })
  })

  it.each<[string, Language]>([
    ['Send ₹150 to Keshav', 'en'],
    ['डेढ़ सौ रुपये केशव को भेजना है', 'hi'],
    ['દોઢસો રૂપિયા કેશવને મોકલવા છે', 'gu'],
    ['Keshav ne 150 rupiya mokalva chhe', 'gu'],
    ['Keshav ko dedh sau rupaye bhejo', 'hinglish'],
  ])('resolves the same saved Keshav for %s', (input, language) => {
    const intent = parseIntent(input, language)
    expect(intent).toMatchObject({ action: 'send', amount: 150, language, ambiguity: [] })
    expect(resolveContacts(intent.recipientRef ?? '').map(contact => contact.id)).toEqual(['keshav'])
  })

  it('keeps an unfamiliar recipient in an amount-first Hindi request', () => {
    const parsed = parseIntent('डेढ़ सौ रुपया XYZ को भेजना है', 'en')
    expect(parsed).toMatchObject({ action: 'send', language: 'hi', amount: 150, recipientRef: 'xyz', ambiguity: [] })
    expect(resolveContacts(parsed.recipientRef!)).toEqual([])
  })

  it('asks which amount the user meant', () => {
    expect(parseIntent('Send 150 or 1,500 to Rahul', 'en')).toMatchObject({
      amount: null, ambiguity: ['ambiguous_amount'],
    })
  })

  it('asks for the missing amount', () => {
    expect(parseIntent('mere bete ko itna bhejo', 'hinglish')).toMatchObject({
      action: 'send', recipientRef: 'my son', amount: null, ambiguity: ['missing_amount'],
    })
  })

  it.each(['shop 24', 'shop24@demo'])('keeps digits in the recipient %s', recipient => {
    expect(parseIntent(`Send 250 to ${recipient}`, 'en')).toMatchObject({
      action: 'send', amount: 250, recipientRef: recipient, ambiguity: [],
    })
    expect(parseIntent(`Send to ${recipient}`, 'en')).toMatchObject({
      action: 'send', amount: null, recipientRef: recipient, ambiguity: ['missing_amount'],
    })
  })

  it('keeps a currency-marked amount after a recipient that contains digits', () => {
    expect(parseIntent('Pay to Shop 24 ₹250', 'en')).toMatchObject({
      action: 'send', amount: 250, recipientRef: 'shop 24', ambiguity: [],
    })
  })

  it.each([
    ['Send ₹250 for groceries to Rahul', 'rahul', 'groceries', []],
    ['Send ₹250 to Rahul for an Uber to the airport', 'rahul', 'an uber to the airport', []],
    ['Send ₹250 for an Uber to the airport', null, 'an uber to the airport', ['missing_recipient']],
    ['Send ₹250 for a ride to the airport to Shop 24', 'shop 24', 'a ride to the airport', []],
  ])('parses the recipient and purpose in %s', (input, recipientRef, purpose, ambiguity) => {
    expect(parseIntent(input, 'en')).toMatchObject({ amount: 250, recipientRef, purpose, ambiguity })
  })

  it.each(['0', '-250', '2.500', '250.123', '1,50', '2e3', '2/3', '250 thousand million', '250 USD', '250 paise'])('declines an unsupported or invalid monetary value %s', (amount) => {
    expect(parseIntent(`Send ${amount} to Rahul`, 'en')).toMatchObject({
      amount: null, ambiguity: ['invalid_amount'],
    })
  })

  it.each([
    ['actually make it 200', 200],
    ['make it 200 instead of 250', 200],
    ['actually 200, not 250', 200],
    ['actually 200 to Amit', 200],
    ['नहीं, २०० रुपये भेजो', 200],
    ['nahin 200 karo', 200],
    ['₹200', 200],
  ])('allows %s as a correction', (input, amount) => {
    expect(parseIntent(input, 'en')).toMatchObject({ action: 'correct', amount })
  })

  it('keeps the recipient explicit when correcting an amount and recipient together', () => {
    expect(parseIntent('actually 200 to Amit', 'en')).toMatchObject({ action: 'correct', recipientRef: 'amit' })
  })

  it.each([
    ['મારે દવા માટે કેશવને ૨૫૦ રૂપિયા મોકલવા છે', 'કેશવ'],
    ['राहुल को दवा के लिए ₹२५० भेजो', 'राहुल'],
  ])('keeps the medicine purpose and payment amount in %s', (input, reference) => {
    expect(parseIntent(input, 'en')).toMatchObject({
      action: 'send', recipientRef: reference, amount: 250, purpose: 'medicine', ambiguity: [],
    })
  })

  it('keeps an amount-only correction from replacing the saved recipient', () => {
    expect(parseIntent('nahin 200 karo', 'en')).toMatchObject({
      action: 'correct', amount: 200, recipientRef: null,
    })
  })

  it('flags alternatives supplied in an amount-only answer', () => {
    expect(parseIntent('250 or 150', 'en')).toMatchObject({
      action: 'correct', amount: null, ambiguity: ['ambiguous_amount'],
    })
  })

  it('redirects explicitly incoming corrections to the receive flow', () => {
    expect(parseIntent('actually I want to receive a refund of ₹250', 'en')).toMatchObject({
      action: 'receive', amount: 250,
    })
  })

  it('updates only the recipient when a correction supplies no amount', () => {
    expect(parseIntent('actually send to Amit', 'en')).toMatchObject({
      action: 'correct', recipientRef: 'amit', amount: null, ambiguity: [],
    })
  })

  it('recognizes a refund as incoming', () => {
    expect(parseIntent('I want to receive a refund of ₹250', 'en')).toMatchObject({
      action: 'receive', purpose: 'refund', amount: 250,
    })
  })

  it('retains recurring intent', () => {
    expect(parseIntent('Send ₹250 to Rahul every month', 'en')).toMatchObject({
      action: 'send', recipientRef: 'rahul', recurring: true,
    })
  })

  it.each([
    ['Check my balance', 'balance'],
    ['हां', 'confirm'],
    ['રદ કરો', 'cancel'],
    ["Don't send 250 to Rahul", 'cancel'],
    ['how do I send 250 to Rahul?', 'unknown'],
    ['I sent 250 to Rahul yesterday', 'unknown'],
    ['Great, thank you!', 'unknown'],
    ['yes but send to Amit', 'unknown'],
  ])('recognizes %s as %s', (input, action) => {
    expect(parseIntent(input, 'en').action).toBe(action)
  })
})

describe('contact resolution', () => {
  it.each(['Keshav', 'केशव', 'કેશવ', 'Keshu'])('matches %s to Keshav', (reference) => {
    expect(resolveContacts(reference).map(contact => contact.id)).toEqual(['keshav'])
  })

  it.each(['my son', 'mere bete', 'मेरे बेटे', 'મારા દીકરા'])('offers every match for %s', (reference) => {
    expect(resolveContacts(reference).map(contact => contact.id)).toEqual(['rahul', 'amit'])
  })

  it('matches a description with a shop type and a locality', () => {
    expect(resolveContacts('ghar ke bagal wala pharmacy ka bhaiya').map(contact => contact.id)).toEqual(['sharma-medical'])
    expect(resolveContacts('pharmacy')).toEqual([])
  })

  it('keeps disjunctive and overlapping recipient names ambiguous', () => {
    expect(resolveContacts('Rahul or Amit').map(contact => contact.id)).toEqual(['rahul', 'amit'])
    expect(resolveContacts('Rahul or Somebody')).toEqual([])
    expect(resolveContacts("Rahul's friend")).toEqual([])
  })

  it('stores an alias only after confirmation without mutating the old mapping', () => {
    const existing = {}
    expect(confirmAlias(existing, 'my buddy', 'keshav', false)).toBe(existing)
    expect(confirmAlias(existing, 'my buddy', 'missing', true)).toBe(existing)
    expect(confirmAlias(existing, 'Rahul', 'keshav', true)).toBe(existing)
    expect(resolveContacts('my buddy', confirmAlias(existing, 'MY buddy', 'keshav', true)).map(contact => contact.id)).toEqual(['keshav'])
    expect(existing).toEqual({})
  })
})
