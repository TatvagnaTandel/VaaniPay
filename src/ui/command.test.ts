import { describe, expect, it } from 'vitest'
import { createPaymentState, emptyDraft, paymentReducer } from '../core/engine'
import { contactPayee, draftFor, isApproval, startsNewCommand } from './command'
import { contacts, resolveContacts } from '../core/contacts'
import { parseIntent } from '../core/parser'

describe('assistant command handoff', () => {
  it('leaves a generic pharmacist unresolved for the user to choose or scan', () => {
    const input = parseIntent('Mare davawala ne 250 rupiya mokalva chhe', 'gu')
    expect(draftFor(input, resolveContacts(input.recipientRef ?? ''), undefined)).toMatchObject({
      action: 'send',
      amount: 250,
      recipient: null,
      recipientRef: 'pharmacist',
    })
  })

  it('retains the QR as ground truth and restarts verification on an amount correction', () => {
    const sharma = contacts.find((contact) => contact.id === 'sharma-medical')!
    const qr = { payee: sharma.name, address: sharma.upi, amount: 250, note: '', recurring: false }
    const draft = { ...emptyDraft(), action: 'send' as const, recipient: contactPayee(sharma), amount: 250, qr }
    const input = parseIntent('Actually make it 200', 'en')
    expect(draftFor(input, [], draft)).toMatchObject({ recipient: draft.recipient, amount: 200, qr })
  })

  it('starts a fresh send without carrying the previous recipient, amount, or payment details', () => {
    const sharma = contacts.find(contact => contact.id === 'sharma-medical')!
    const previous = {
      ...emptyDraft(), action: 'send' as const, recipient: contactPayee(sharma), amount: 250,
      purpose: 'Medicine', recurring: true, familyRequest: true, requesterKnown: false,
      qr: { payee: sharma.name, address: sharma.upi, amount: 250, note: 'Medicine', recurring: true },
    }
    expect(draftFor(parseIntent('Send to Amit', 'en'), resolveContacts('Amit'), previous)).toMatchObject({
      recipient: { id: 'amit' }, amount: null, purpose: '', qr: null,
      recurring: false, familyRequest: false, requesterKnown: true,
    })
    expect(draftFor(parseIntent('Send ₹200', 'en'), [], previous)).toMatchObject({ recipient: null, amount: 200 })
  })

  it('keeps the amount and purpose during a recipient-only correction', () => {
    const previous = draftFor(parseIntent('Send 250 to Rahul for lunch', 'en'), resolveContacts('Rahul'), null)
    const input = parseIntent('Actually Amit', 'en')
    expect(draftFor(input, resolveContacts(input.recipientRef ?? ''), previous)).toMatchObject({
      recipient: { id: 'amit' }, amount: 250, purpose: 'lunch',
    })
  })

  it('keeps a blocked incoming QR pinned during send and amount corrections', () => {
    const now = 1
    const qr = { payee: 'Amit', address: 'amit@simulation', amount: 250, note: '', recurring: false }
    const incoming = { ...emptyDraft(), action: 'receive' as const, amount: 250 }
    const interpreting = paymentReducer(createPaymentState(), { type: 'INTERPRET' })
    const receive = paymentReducer(interpreting, { type: 'RESOLVE', draft: incoming, now })
    const scanning = paymentReducer(receive, { type: 'START_SCAN' })
    const blocked = paymentReducer(scanning, { type: 'SCAN_MATCH', qr, now })
    for (const text of ['Actually send ₹250 to Amit', 'Make it ₹200']) {
      const input = parseIntent(text, 'en')
      const correction = draftFor(input, resolveContacts(input.recipientRef ?? ''), blocked.draft)
      const edit = paymentReducer(blocked, { type: 'INTERPRET', fresh: startsNewCommand(input) })
      const corrected = paymentReducer(edit, { type: 'RESOLVE', draft: { ...correction, qr: null }, now })
      expect(corrected).toMatchObject({ phase: 'blocked', draft: { action: 'receive', qr } })
      expect(corrected.shield?.reasons.map(rule => rule.id)).toContain('direction')
      expect(paymentReducer(corrected, { type: 'AUTHORIZE', now })).toBe(corrected)
    }

    const input = parseIntent('Send to Amit', 'en')
    const fresh = paymentReducer(blocked, { type: 'INTERPRET', fresh: startsNewCommand(input) })
    const next = paymentReducer(fresh, { type: 'RESOLVE', draft: draftFor(input, resolveContacts('Amit'), blocked.draft), now })
    expect(next).toMatchObject({ phase: 'clarifying', draft: { action: 'send', qr: null, amount: null } })
  })

  it('does not treat a sentence containing yes as unconditional approval', () => {
    expect(isApproval('yes')).toBe(true)
    expect(isApproval('yes, but make it 200')).toBe(false)
    expect(isApproval('હા')).toBe(true)
  })
})
