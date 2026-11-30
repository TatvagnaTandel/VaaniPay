import { describe, expect, it } from 'vitest'
import { contacts } from '../core/contacts'
import { compactText } from '../core/compact'
import { contactPayee } from './command'
import * as copy from './copy'

describe('language preferences', () => {
  it('preserves the saved choice and starts former Automatic users in their last language', () => {
    expect(copy.decodeLanguagePreference({ choice: 'hinglish', detected: 'hi' })).toBe('hinglish')
    expect(copy.decodeLanguagePreference({ choice: 'auto', detected: 'hi' })).toBe('hi')
  })

  it('reads saved language codes and defaults to English for invalid or missing settings', () => {
    expect(copy.decodeLanguagePreference('gu')).toBe('gu')
    expect(copy.decodeLanguagePreference({ choice: 'toString', detected: 'fr' })).toBe('en')
    expect(copy.decodeLanguagePreference(null)).toBe('en')
  })
})

describe('payment narration', () => {
  it('reads the dictated words and amount after the recipient guidance', () => {
    const transcript = 'Dava wale Kuchh To 250 bhejo'
    const clarification = copy.paymentClarification('hinglish', 'recipient', transcript, '₹250')
    expect(clarification.text).toContain('Saved contact select kijiye')
    expect(clarification.spoken).toMatch(/QR scan kijiye\. Aapne kaha, Dava wale Kuchh To 250 bhejo\. Rakam ₹250\./u)
    expect(clarification.compact?.text).toMatch(/संपर्क चुनें.*स्कैन करें। आपने कहा, Dava wale कुछ तो ढाई सौ bhejo। रक़म ₹250।/u)
    expect(compactText(clarification.compact?.text ?? '', 'hi', true)).toContain('ढाई सौ रुपये')
  })

  it.each(['en', 'hi', 'gu', 'hinglish'] as const)('keeps quoted words and the amount out of %s private clarification', language => {
    const clarification = copy.paymentClarification(language, 'recipient', 'Dava wale Kuchh To २५० bhejo', '₹250')
    expect(clarification.spoken).toContain('Dava wale Kuchh To २५० bhejo')
    expect(clarification.privateSpoken).toBeTruthy()
    for (const text of [clarification.privateSpoken, clarification.compact?.privateText ?? '']) {
      expect(text).not.toMatch(/Dava wale|२५०|₹|250|ढाई सौ|અઢીસો/u)
    }
  })

  it.each([
    ['rahul', 'રાહુલ', 'राहुल'],
    ['amit', 'અમિત', 'अमित'],
    ['keshav', 'કેશવ', 'केशव'],
    ['sharma-medical', 'શર્મા મેડિકલ સ્ટોર', 'शर्मा मेडिकल स्टोर'],
  ])('pronounces the saved %s contact in the active language', (id, gu, hi) => {
    const payee = contactPayee(contacts.find(contact => contact.id === id)!)
    for (const [language, voice, name] of [['gu', 'gu', gu], ['hi', 'hi', hi], ['hinglish', 'hi', hi]] as const) {
      const review = copy.paymentReview(language, payee, '₹150')
      expect(review.text).toContain(payee.name)
      expect(review.privateText).toContain(payee.name)
      expect(compactText(review.compact?.text ?? '', voice)).toContain(name)
      expect(compactText(review.compact?.privateText ?? '', voice)).toContain(name)
      expect(review.compact?.privateText).not.toMatch(/₹|150|डेढ़ सौ|દોઢસો/u)

      const receipt = copy.paymentCompletion(language, { recipient: payee, amount: 150, id: 'SIM-001' })
      expect(receipt.text).toContain(payee.name)
      expect(receipt.text).toContain('SIM-001')
      expect(receipt.privateText).toContain('SIM-001')
      expect(compactText(receipt.compact?.text ?? '', voice)).toContain(name)
      expect(compactText(receipt.compact?.privateText ?? '', voice)).toContain(name)
      expect(receipt.compact?.privateText).not.toMatch(/₹|150|डेढ़ सौ|દોઢસો/u)
    }
  })

  it('keeps English narration and unverified QR recipients as entered', () => {
    const payee = { id: 'qr:keshav@some-bank', name: 'Keshav', address: 'keshav@some-bank' }
    expect(copy.paymentReview('gu', payee, '₹150').compact?.text).toContain('Keshav')
    expect(copy.paymentReview('gu', { ...payee, id: 'keshav' }, '₹150').compact?.text).toContain('Keshav')
    expect(copy.paymentReview('en', payee, '₹150').compact?.text).toContain('Keshav')
    expect(copy.paymentCompletion('en', { recipient: payee, amount: 150, id: 'SIM-001' })).toMatchObject({
      title: 'Simulated payment complete',
      text: '₹150 sent to Keshav. Reference SIM-001.',
      privateText: 'Simulated payment sent to Keshav. Reference SIM-001.',
    })
  })

  it('gives the English device voice a pronunciation hint only for the saved Keshav', () => {
    const recipient = contactPayee(contacts.find(contact => contact.id === 'keshav')!)
    for (const message of [
      copy.paymentReview('en', recipient, '₹150'),
      copy.paymentCompletion('en', { recipient, amount: 150, id: 'SIM-001' }),
    ]) {
      expect(message.text).toContain('Keshav')
      expect(message.privateText).toContain('Keshav')
      expect(message.spoken?.text).toContain('Kay-shuv')
      expect(message.spoken?.text).toContain('₹150')
      expect(message.spoken?.privateText).toContain('Kay-shuv')
      expect(message.spoken?.privateText).not.toMatch(/₹|150/u)
      expect(message.compact?.text).toContain('Keshav')
      expect(message.compact?.privateText).toContain('Keshav')
      expect(message.compact?.text).toContain('₹150')
      expect(message.compact?.text).not.toContain('SIM-001')
      expect(message.compact?.privateText).not.toMatch(/₹|150|SIM-001/u)
    }
    expect(copy.paymentReview('en', { ...recipient, address: 'keshav@some-bank' }, '₹150').spoken).toBeUndefined()
  })
})
