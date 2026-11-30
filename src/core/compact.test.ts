import { describe, expect, it, vi } from 'vitest'
import { compactText, compactVoice } from './compact'

describe('Compact payment readback', () => {
  it('uses the bundled English voice on a supported browser', () => {
    vi.stubGlobal('Worker', class {})
    vi.stubGlobal('AudioContext', class {})
    vi.stubGlobal('DecompressionStream', class {})
    try {
      expect(compactVoice('en')).toBe('en')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([
    ['Your balance is ₹1,25,003.50.', 'Your balance is one lakh twenty five thousand three rupees and fifty paise.'],
    ['Send ₹1.01.', 'Send one rupee and one paisa.'],
    ['Amount ₹0.50.', 'Amount fifty paise.'],
    ['You said, send 250.5 to Keshav.', 'You said, send two hundred fifty point five to Keshav.'],
    ['Check the QR or enter the UPI ID.', 'Check the cue are or enter the you pee eye eye dee.'],
    ['₹150.125', undefined],
    ['₹25,00', undefined],
    ['You said, send −250.', undefined],
    ['Reference SIM-M-000076.', undefined],
    ['Send ₹250 to કેશવ.', undefined],
    ['Send ₹250 to José.', undefined],
  ] as const)('prepares English readback for %s', (text, expected) => {
    expect(compactText(text, 'en')).toBe(expected)
  })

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
