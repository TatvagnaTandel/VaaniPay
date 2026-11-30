import { describe, expect, it } from 'vitest'
import { compactText } from './compact'

describe('Compact payment readback', () => {
  it('preserves the pronunciation of common Hinglish review terms', () => {
    expect(compactText('Payment ki details dekh lein. Sahi hai?', 'hi', true))
      .toBe('पेमेंट ki डिटेल्स dekh लें. सही hai?')
  })

  it.each([
    ['₹१५० भेजने हैं।', 'hi', 'डेढ़ सौ रुपये भेजने हैं।'],
    ['₹૨૫૦ મોકલો.', 'gu', 'અઢીસો રૂપિયા મોકલો.'],
    ['Balance ₹25,000.05.', 'hi', 'Balance पच्चीस हज़ार रुपये और पाँच पैसे.'],
    ['₹99.99.', 'gu', 'નવ્વાણું રૂપિયા અને નવ્વાણું પૈસા.'],
    ['Reference SIM-076.', 'hi', undefined],
    ['₹150.125', 'hi', undefined],
  ] as const)('safely prepares %s', (text, voice, expected) => {
    expect(compactText(text, voice)).toBe(expected)
  })
})
