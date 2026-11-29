import { describe, expect, it } from 'vitest'
import { emptyDraft } from '../core/engine'
import { contactPayee, draftFor, isApproval } from './command'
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

  it('does not treat a sentence containing yes as unconditional approval', () => {
    expect(isApproval('yes')).toBe(true)
    expect(isApproval('yes, but make it 200')).toBe(false)
    expect(isApproval('હા')).toBe(true)
  })
})
