import { describe, expect, it } from 'vitest'
import {
  createPaymentState, emptyDraft, intentShield, paymentReducer, paymentSnapshot,
  type PaymentDraft, type PaymentEvent, type PaymentState, type QrPayload,
} from './engine'

const now = 1_000_000
const sharma = { id: 'sharma-medical', name: 'Sharma Medical Store', address: 'sharma@demo' }
const qr = { payee: sharma.name, address: sharma.address, amount: 250, note: 'Medicine', recurring: false }
const payment = { ...emptyDraft(), action: 'send', recipient: sharma, amount: 250 } satisfies PaymentDraft

function resolve(state: PaymentState, draft: PaymentDraft = payment): PaymentState {
  return paymentReducer(paymentReducer(state, { type: 'INTERPRET' }), { type: 'RESOLVE', draft, now })
}

function verify(state: PaymentState): PaymentState {
  const events: PaymentEvent[] = [{ type: 'CONFIRM', now }, { type: 'VERIFY', now }]
  return events.reduce(paymentReducer, state)
}

describe('IntentShield', () => {
  it('blocks a refund request carried by a payment QR', () => {
    const state = paymentReducer(resolve(createPaymentState(), { ...payment, action: 'receive', recipient: null }), { type: 'START_SCAN' })
    const scanned = paymentReducer(state, { type: 'SCAN_MATCH', qr, now })
    expect(scanned.phase).toBe('blocked')
    expect(scanned.shield?.reasons.map(rule => rule.id)).toContain('direction')
    expect(paymentReducer(scanned, { type: 'AUTHORIZE', now })).toBe(scanned)
    const corrected = resolve(scanned, payment)
    expect(corrected).toMatchObject({ phase: 'blocked', draft: { action: 'receive', qr } })
    expect(corrected.shield?.reasons.map(rule => rule.id)).toContain('direction')
  })

  it('blocks an intended amount or recipient that differs from the QR', () => {
    const shield = intentShield({ ...payment, amount: 200, qr: { ...qr, address: 'different@demo' } }, [], now)
    expect(shield.level).toBe('BLOCK')
    expect(shield.reasons.map(rule => rule.id)).toEqual(['amount_mismatch', 'recipient_mismatch'])
  })

  it('blocks a conflicting payee name at a matching saved address', () => {
    const recipient = { id: 'rahul', name: 'Rahul', address: 'rahul@simulation' }
    const state = { ...payment, recipient }
    const payload = { ...qr, address: recipient.address }
    expect(intentShield({ ...state, qr: { ...payload, payee: 'Amit' } }, [], now).level).toBe('BLOCK')
    expect(intentShield({ ...state, qr: { ...payload, payee: 'રાહુલ' } }, [], now).level).toBe('OK')
    expect(intentShield({ ...state, qr: { ...payload, payee: recipient.address } }, [], now).level).toBe('OK')
  })

  it('blocks unresolved recipients and mismatched recurring requests', () => {
    const shield = intentShield({ ...payment, recipientAmbiguous: true, qr: { ...qr, recurring: true } }, [], now)
    expect(shield.level).toBe('BLOCK')
    expect(shield.reasons.map(rule => rule.id)).toEqual(['recipient_ambiguity', 'frequency_mismatch'])
  })

  it('flags family requests from an unknown sender for separate reconfirmation', () => {
    const state = verify(resolve(createPaymentState(), { ...payment, familyRequest: true, requesterKnown: false }))
    expect(state.phase).toBe('verifying')
    expect(state.shield?.level).toBe('CAUTION')
    expect(paymentReducer(state, { type: 'AUTHORIZE', now })).toBe(state)
    expect(paymentReducer(state, { type: 'RECONFIRM', now }).phase).toBe('authenticating')
  })
})

describe('payment state machine', () => {
  it('requires a confirmation, verification and separate manual authorization', () => {
    const initial = createPaymentState()
    expect(paymentReducer(initial, { type: 'RESOLVE', draft: payment, now })).toBe(initial)
    const readback = resolve(initial)
    expect(readback.phase).toBe('awaiting_confirmation')
    expect(paymentReducer(readback, { type: 'VERIFY', now })).toBe(readback)
    expect(paymentReducer(readback, { type: 'AUTHORIZE', now })).toBe(readback)
    const approved = verify(readback)
    expect(approved.phase).toBe('authenticating')
    expect(approved.accounts.main.ledger).toHaveLength(0)
    const completed = paymentReducer(approved, { type: 'AUTHORIZE', now })
    expect(completed.phase).toBe('completed')
    expect(completed.accounts.main.balance).toBe(initial.accounts.main.balance - 250)
    expect(completed.result).toMatchObject({ kind: 'payment', transaction: { amount: 250, recipient: sharma } })
    expect(paymentReducer(completed, { type: 'AUTHORIZE', now })).toBe(completed)
  })

  it('resolves a scan without silently changing a spoken amount and rechecks its correction', () => {
    const spoken = resolve(createPaymentState(), { ...payment, amount: 200 })
    const scanning = paymentReducer(spoken, { type: 'START_SCAN' })
    const blocked = paymentReducer(scanning, { type: 'SCAN_MATCH', qr, now })
    expect(blocked.phase).toBe('blocked')
    expect(blocked.draft?.amount).toBe(200)
    expect(paymentReducer(blocked, { type: 'RECONFIRM', now })).toBe(blocked)
    const corrected = resolve(blocked, payment)
    expect(corrected.draft?.qr).toEqual(qr)
    expect(corrected.shield?.level).toBe('OK')
    expect(corrected.phase).toBe('awaiting_confirmation')
  })

  it('keeps an ambiguous amount unresolved even when a QR declares a value', () => {
    const spoken = resolve(createPaymentState(), { ...payment, amount: null, amountAmbiguous: true })
    const scanning = paymentReducer(spoken, { type: 'START_SCAN' })
    const scanned = paymentReducer(scanning, { type: 'SCAN_MATCH', qr, now })
    expect(scanned.phase).toBe('clarifying')
    expect(scanned.draft?.amount).toBeNull()
  })

  it('blocks a scanned payee that differs from an unresolved named recipient', () => {
    const intent = resolve(createPaymentState(), { ...payment, recipient: null, recipientRef: 'Ramesh' })
    const scanning = paymentReducer(intent, { type: 'START_SCAN' })
    const scanned = paymentReducer(scanning, { type: 'SCAN_MATCH', qr, now })
    expect(scanned.phase).toBe('blocked')
    expect(scanned.shield?.reasons.map(rule => rule.id)).toContain('recipient_mismatch')
    const rescanning = paymentReducer(scanned, { type: 'START_SCAN' })
    const intendedQr = { ...qr, payee: 'Ramesh', address: 'ramesh@demo' }
    const corrected = paymentReducer(rescanning, { type: 'SCAN_MATCH', qr: intendedQr, now })
    expect(corrected.phase).toBe('awaiting_confirmation')
    expect(corrected.draft?.recipient?.address).toBe(intendedQr.address)
  })

  it.each([false, true])('replaces QR-provided fields on rescan even when the first QR is blocked (%s)', blocked => {
    const intended = resolve(createPaymentState(), { ...emptyDraft(), action: 'send', recipientRef: 'Ramesh' })
    const first = blocked ? qr : { ...qr, payee: 'Ramesh', address: 'ramesh@demo' }
    const scan = (state: PaymentState, payload: QrPayload) =>
      paymentReducer(paymentReducer(state, { type: 'START_SCAN' }), { type: 'SCAN_MATCH', qr: payload, now })
    const scanned = scan(intended, first)
    expect(scanned.phase).toBe(blocked ? 'blocked' : 'awaiting_confirmation')
    const replacement = { ...qr, payee: 'Ramesh', address: 'ramesh@demo', amount: 340, note: 'Groceries' }
    expect(scan(scanned, replacement)).toMatchObject({
      phase: 'awaiting_confirmation', draft: { amount: 340, purpose: 'Groceries', qr: replacement },
    })
    expect(scan(scanned, { ...replacement, amount: null, note: '' })).toMatchObject({
      phase: 'clarifying', draft: { amount: null, purpose: '' },
    })
  })

  it('retains a spoken amount and purpose across QR replacement and reload even if they match the first QR', () => {
    const intended = resolve(createPaymentState(), { ...payment, purpose: qr.note })
    const scanned = paymentReducer(paymentReducer(intended, { type: 'START_SCAN' }), { type: 'SCAN_MATCH', qr, now })
    const resumed = paymentReducer(createPaymentState(paymentSnapshot(scanned)), { type: 'RESUME', now })
    const replacement = { ...qr, amount: 340, note: 'Groceries' }
    const rescanned = paymentReducer(paymentReducer(resumed, { type: 'START_SCAN' }), { type: 'SCAN_MATCH', qr: replacement, now })
    expect(rescanned.phase).toBe('blocked')
    expect(rescanned.draft).toMatchObject({ amount: 250, purpose: 'Medicine', qr: replacement })
    expect(rescanned.shield?.reasons.map(rule => rule.id)).toContain('amount_mismatch')
  })

  it('asks for an amount again when replacing a legacy scan with uncertain provenance', () => {
    const first = { ...qr, payee: 'Ramesh', address: 'ramesh@demo' }
    const draft = {
      ...emptyDraft(), action: 'send', recipient: { id: 'qr:ramesh@demo', name: first.payee, address: first.address },
      amount: 250, purpose: qr.note, qr: first,
    }
    const restored = createPaymentState({ version: 1, draft })
    const resumed = paymentReducer(restored, { type: 'RESUME', now })
    const replacement = { ...first, amount: 340, note: '' }
    const rescanned = paymentReducer(paymentReducer(resumed, { type: 'START_SCAN' }), { type: 'SCAN_MATCH', qr: replacement, now })
    expect(rescanned).toMatchObject({ phase: 'clarifying', draft: { amount: null, amountAmbiguous: true, purpose: '', qr: replacement } })
    expect(paymentReducer(rescanned, { type: 'CONFIRM', now })).toBe(rescanned)
    expect(resolve(rescanned, { ...rescanned.draft!, amount: 340, amountAmbiguous: false }).phase).toBe('awaiting_confirmation')
  })

  it('returns to the prior QR review when a replacement scan is cancelled', () => {
    const scanning = paymentReducer(createPaymentState(), { type: 'START_SCAN' })
    const review = paymentReducer(scanning, { type: 'SCAN_MATCH', qr, now })
    const replacing = paymentReducer(review, { type: 'START_SCAN' })
    expect(paymentReducer(replacing, { type: 'STOP_SCAN', now })).toMatchObject({
      phase: 'awaiting_confirmation', draft: review.draft,
    })
  })

  it('does not resume a legacy unrecognized command as a payment draft', () => {
    const restored = createPaymentState({ version: 1, draft: emptyDraft() })
    expect(restored).toMatchObject({ phase: 'idle', draft: null, interrupted: false })
    expect(resolve(restored, { ...emptyDraft(), action: 'balance' }).result?.kind).toBe('balance')
  })

  it('requires duplicate reconfirmation within ten minutes and expires the warning', () => {
    const approved = verify(resolve(createPaymentState()))
    const completed = paymentReducer(approved, { type: 'AUTHORIZE', now })
    const repeat = verify(resolve(paymentReducer(completed, { type: 'RESET' })))
    expect(repeat.shield?.reasons.map(rule => rule.id)).toEqual(['duplicate'])
    expect(paymentReducer(repeat, { type: 'CONFIRM', now })).toBe(repeat)
    expect(paymentReducer(repeat, { type: 'AUTHORIZE', now })).toBe(repeat)
    expect(paymentReducer(repeat, { type: 'RECONFIRM', now }).phase).toBe('authenticating')
    expect(intentShield(payment, completed.accounts.main.ledger, now + 600_001).level).toBe('OK')
  })

  it('preserves the draft across storage reload but requires resume and fresh consent', () => {
    const approved = verify(resolve(createPaymentState()))
    const reloaded = createPaymentState(JSON.parse(JSON.stringify(paymentSnapshot(approved))))
    expect(reloaded.interrupted).toBe(true)
    expect(reloaded.draft).toEqual(payment)
    expect(paymentReducer(reloaded, { type: 'AUTHORIZE', now })).toBe(reloaded)
    const resumed = paymentReducer(reloaded, { type: 'RESUME', now })
    expect(resumed.phase).toBe('awaiting_confirmation')
    expect(resumed.interrupted).toBe(false)
    expect(paymentReducer(resumed, { type: 'AUTHORIZE', now })).toBe(resumed)
  })

  it('never debits a failed request or automatically retries it', () => {
    const approved = verify(resolve(createPaymentState()))
    const failed = paymentReducer(approved, { type: 'AUTHORIZE', now, injectFailure: true })
    expect(failed).toMatchObject({ phase: 'failed', error: 'network' })
    expect(failed.accounts).toBe(approved.accounts)
    expect(paymentReducer(failed, { type: 'AUTHORIZE', now })).toBe(failed)
  })

  it('returns from listening without granting a draft confirmation', () => {
    const initial = createPaymentState()
    const idleListening = paymentReducer(initial, { type: 'LISTEN' })
    expect(paymentReducer(idleListening, { type: 'STOP_LISTEN', now }).phase).toBe('idle')
    const listening = paymentReducer(verify(resolve(initial)), { type: 'LISTEN' })
    const stopped = paymentReducer(listening, { type: 'STOP_LISTEN', now })
    expect(stopped.phase).toBe('awaiting_confirmation')
    expect(stopped.draft).toEqual(payment)
    expect(paymentReducer(stopped, { type: 'AUTHORIZE', now })).toBe(stopped)
  })

  it('uses the main and practice ledgers independently and counts each practice completion once', () => {
    const initial = createPaymentState()
    const practice = paymentReducer(initial, { type: 'SET_MODE', mode: 'practice' })
    const scenario = paymentReducer(practice, { type: 'SET_SCENARIO', scenario: 'merchant' })
    const completed = paymentReducer(verify(resolve(scenario)), { type: 'AUTHORIZE', now })
    expect(completed.accounts.practice.balance).toBe(9_750)
    expect(completed.accounts.main).toEqual(initial.accounts.main)
    const recorded = paymentReducer(completed, { type: 'COMPLETE_SCENARIO', scenario: 'merchant' })
    expect(recorded.practiceCompletions.merchant).toBe(1)
    expect(paymentReducer(recorded, { type: 'COMPLETE_SCENARIO', scenario: 'merchant' })).toBe(recorded)
    const reloaded = createPaymentState(paymentSnapshot(recorded))
    expect(reloaded.accounts.practice.balance).toBe(9_750)
    expect(reloaded.practiceCompletions.merchant).toBe(1)
    expect(reloaded.accounts.main.ledger).toHaveLength(0)
  })

  it('rejects unaffordable payments and invalid balance overrides in saved data', () => {
    const snapshot = paymentSnapshot(createPaymentState())
    const initial = createPaymentState({ ...snapshot, accounts: { ...snapshot.accounts, main: { balance: 999_999, ledger: [] } } })
    const bigPayment = { ...payment, amount: initial.accounts.main.balance + 1 }
    const failed = paymentReducer(verify(resolve(initial, bigPayment)), { type: 'AUTHORIZE', now })
    expect(failed).toMatchObject({ phase: 'failed', error: 'insufficient_funds' })
    expect(failed.accounts.main).toEqual(snapshot.accounts.main)
  })

  it('does not credit practice for an unrelated recipient or block', () => {
    const practice = paymentReducer(createPaymentState(), { type: 'SET_MODE', mode: 'practice' })
    const family = paymentReducer(practice, { type: 'SET_SCENARIO', scenario: 'family' })
    const merchantResult = paymentReducer(verify(resolve(family)), { type: 'AUTHORIZE', now })
    expect(paymentReducer(merchantResult, { type: 'COMPLETE_SCENARIO', scenario: 'family' })).toBe(merchantResult)

    const scam = paymentReducer(practice, { type: 'SET_SCENARIO', scenario: 'scam' })
    const frequencyBlock = resolve(scam, { ...payment, recurring: true })
    expect(paymentReducer(frequencyBlock, { type: 'COMPLETE_SCENARIO', scenario: 'scam' })).toBe(frequencyBlock)
    const refundBlock = resolve(scam, { ...payment, action: 'receive', qr })
    const recorded = paymentReducer(refundBlock, { type: 'COMPLETE_SCENARIO', scenario: 'scam' })
    expect(recorded.practiceCompletions.scam).toBe(1)
    const resumed = paymentReducer(createPaymentState(paymentSnapshot(recorded)), { type: 'RESUME', now })
    expect(paymentReducer(resumed, { type: 'COMPLETE_SCENARIO', scenario: 'scam' })).toBe(resumed)
  })

  it.each([
    { scenario: 'merchant', recipient: sharma, amount: 250 },
    { scenario: 'family', recipient: { id: 'rahul', name: 'Rahul', address: 'rahul@simulation' }, amount: 500 },
  ] as const)('credits $scenario practice only at the scenario amount', ({ scenario, recipient, amount }) => {
    const practice = paymentReducer(createPaymentState(), { type: 'SET_MODE', mode: 'practice' })
    const exercise = paymentReducer(practice, { type: 'SET_SCENARIO', scenario })
    const draft = resolve(exercise, { ...payment, recipient, amount })
    const altered = resolve(draft, { ...payment, recipient, amount: 200 })
    const paidWrongAmount = paymentReducer(verify(altered), { type: 'AUTHORIZE', now })
    expect(paymentReducer(paidWrongAmount, { type: 'COMPLETE_SCENARIO', scenario })).toBe(paidWrongAmount)
    const paidCorrectAmount = paymentReducer(verify(draft), { type: 'AUTHORIZE', now })
    expect(paymentReducer(paidCorrectAmount, { type: 'COMPLETE_SCENARIO', scenario }).practiceCompletions[scenario]).toBe(1)
  })
})
