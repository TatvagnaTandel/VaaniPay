import { resolveContacts } from './contacts'

export type PaymentPhase = 'idle' | 'listening' | 'interpreting' | 'clarifying' | 'scanning' |
  'awaiting_confirmation' | 'verifying' | 'blocked' | 'authenticating' | 'completed' | 'failed' | 'cancelled'
export type AccountMode = 'main' | 'practice'
export type PracticeScenario = 'merchant' | 'family' | 'balance' | 'scam'

export interface Payee {
  id: string
  name: string
  address: string
}

export interface QrPayload {
  payee: string
  address: string
  amount: number | null
  note: string
  recurring: boolean
}

export interface PaymentDraft {
  action: 'send' | 'receive' | 'balance' | 'unknown'
  recipient: Payee | null
  recipientRef?: string
  amount: number | null
  amountFromQr?: boolean
  purpose: string
  purposeFromQr?: boolean
  recurring: boolean
  recipientAmbiguous: boolean
  amountAmbiguous: boolean
  familyRequest: boolean
  requesterKnown: boolean
  qr: QrPayload | null
}

export interface Transaction {
  id: string
  recipient: Payee
  amount: number
  purpose: string
  createdAt: number
}

export const INTENT_SHIELD_RULES = [
  { id: 'direction', trigger: 'An incoming-payment intent is paired with a payment QR', severity: 'BLOCK', text: 'This QR asks you to send money. Stop here if you expected to receive money.' },
  { id: 'amount_mismatch', trigger: 'The intended and QR amounts differ', severity: 'BLOCK', text: 'The requested amount differs from the amount in the QR code.' },
  { id: 'recipient_mismatch', trigger: 'The intended recipient and QR payee or address differ', severity: 'BLOCK', text: 'The QR code identifies a different recipient.' },
  { id: 'recipient_ambiguity', trigger: 'The recipient has not been uniquely resolved', severity: 'BLOCK', text: 'Choose the recipient before continuing.' },
  { id: 'duplicate', trigger: 'A payment to the same recipient for the same amount completed within ten minutes', severity: 'CAUTION', text: 'A payment to this recipient for this amount completed in the last ten minutes. Confirm again if you intend another payment.' },
  { id: 'frequency_mismatch', trigger: 'The draft and QR disagree about a one-time or recurring payment', severity: 'BLOCK', text: 'The QR code and your request disagree about whether the payment repeats.' },
  { id: 'unknown_family_request', trigger: 'A purported family member requests money from a number outside contacts', severity: 'CAUTION', text: 'This request came from an unknown number. Check with your family member through a contact you recognize before confirming again.' },
  { id: 'unsupported_frequency', trigger: 'The draft requests a recurring payment with no QR frequency conflict', severity: 'BLOCK', text: 'This simulation supports one-time payments. A recurring payment cannot be set up here.' },
] as const

export type Rule = (typeof INTENT_SHIELD_RULES)[number]
export interface ShieldResult {
  level: 'OK' | 'CAUTION' | 'BLOCK'
  reasons: Rule[]
}

const startingBalances = { main: 25_000, practice: 10_000 }
const emptyCompletions = { merchant: 0, family: 0, balance: 0, scam: 0 }
const tenMinutes = 600_000

interface Account {
  balance: number
  ledger: Transaction[]
}

export interface PaymentState {
  phase: PaymentPhase
  draft: PaymentDraft | null
  interrupted: boolean
  shield: ShieldResult | null
  result: { kind: 'balance'; balance: number } | { kind: 'payment'; transaction: Transaction } | null
  error: 'network' | 'insufficient_funds' | null
  mode: AccountMode
  accounts: Record<AccountMode, Account>
  practiceCompletions: Record<PracticeScenario, number>
  scenario: PracticeScenario | null
  practiceRecorded: boolean
}

export type PaymentEvent =
  | { type: 'LISTEN' | 'START_SCAN' | 'CANCEL' | 'INTERRUPT' | 'RESET' }
  | { type: 'INTERPRET'; fresh?: boolean }
  | { type: 'RESOLVE'; draft: PaymentDraft; now: number }
  | { type: 'SCAN_MATCH'; qr: QrPayload; now: number }
  | { type: 'CONFIRM' | 'VERIFY' | 'RECONFIRM' | 'RESUME' | 'STOP_LISTEN' | 'STOP_SCAN'; now: number }
  | { type: 'AUTHORIZE'; now: number; injectFailure?: boolean }
  | { type: 'SET_MODE'; mode: AccountMode }
  | { type: 'SET_SCENARIO' | 'COMPLETE_SCENARIO'; scenario: PracticeScenario }

export function emptyDraft(): PaymentDraft {
  return {
    action: 'unknown', recipient: null, amount: null, purpose: '', recurring: false,
    recipientAmbiguous: false, amountAmbiguous: false, familyRequest: false, requesterKnown: true, qr: null,
  }
}

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase()
}

function normalizeReference(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

function qrPayeeMatches(recipient: Payee, qr: QrPayload): boolean {
  if (normalizeAddress(qr.payee) === normalizeAddress(qr.address) ||
    normalizeReference(qr.payee) === normalizeReference(recipient.name)) return true
  const [match, other] = resolveContacts(qr.payee)
  return !!match && !other && match.id === recipient.id
}

export function intentShield(draft: PaymentDraft, ledger: readonly Transaction[], now: number): ShieldResult {
  const { action, amount, recipient, qr } = draft
  const address = recipient ? normalizeAddress(recipient.address) : null
  const reference = draft.recipientRef ? normalizeReference(draft.recipientRef) : ''
  const namedMismatch = !!qr && (!recipient || recipient.id.startsWith('qr:')) && !!reference &&
    reference !== 'pharmacist' && reference !== normalizeReference(qr.payee) && reference !== normalizeReference(qr.address)
  const selectedMismatch = !!recipient && !!qr && (address !== normalizeAddress(qr.address) || !qrPayeeMatches(recipient, qr))
  const frequencyMismatch = !!qr && qr.recurring !== draft.recurring
  const matches: Record<Rule['id'], boolean> = {
    direction: action === 'receive' && !!qr,
    amount_mismatch: amount !== null && qr?.amount != null && amount !== qr.amount,
    recipient_mismatch: namedMismatch || selectedMismatch,
    recipient_ambiguity: action === 'send' && (draft.recipientAmbiguous || !recipient),
    duplicate: action === 'send' && ledger.some(transaction =>
      normalizeAddress(transaction.recipient.address) === address && transaction.amount === amount &&
      transaction.createdAt <= now && now - transaction.createdAt <= tenMinutes),
    frequency_mismatch: frequencyMismatch,
    unknown_family_request: draft.familyRequest && !draft.requesterKnown,
    unsupported_frequency: action === 'send' && draft.recurring && !frequencyMismatch,
  }
  const reasons = INTENT_SHIELD_RULES.filter(rule => matches[rule.id])
  const level = reasons.some(rule => rule.severity === 'BLOCK') ? 'BLOCK' : reasons.length ? 'CAUTION' : 'OK'
  return { level, reasons }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim()
}

function validAmount(value: unknown): value is number {
  if (typeof value !== 'number' || value <= 0) return false
  const paise = Math.round(value * 100)
  return Number.isSafeInteger(paise) && paise / 100 === value
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function validRecipient(value: unknown): value is Payee {
  return isRecord(value) && nonempty(value.id) && nonempty(value.name) && nonempty(value.address)
}

function validQr(value: unknown): value is QrPayload {
  return isRecord(value) && nonempty(value.payee) && nonempty(value.address) &&
    (value.amount === null || validAmount(value.amount)) && typeof value.note === 'string' && typeof value.recurring === 'boolean'
}

function validDraft(value: unknown): value is PaymentDraft {
  return isRecord(value) && (value.action === 'send' || value.action === 'receive' || value.action === 'balance' || value.action === 'unknown') &&
    (value.recipient === null || validRecipient(value.recipient)) &&
    (value.recipientRef === undefined || typeof value.recipientRef === 'string') &&
    (value.amount === null || validAmount(value.amount)) && typeof value.purpose === 'string' &&
    (value.amountFromQr === undefined || typeof value.amountFromQr === 'boolean') &&
    (value.purposeFromQr === undefined || typeof value.purposeFromQr === 'boolean') &&
    typeof value.recurring === 'boolean' && typeof value.recipientAmbiguous === 'boolean' &&
    typeof value.amountAmbiguous === 'boolean' && typeof value.familyRequest === 'boolean' &&
    typeof value.requesterKnown === 'boolean' && (value.qr === null || validQr(value.qr))
}

function isScenario(value: unknown): value is PracticeScenario {
  return value === 'merchant' || value === 'family' || value === 'balance' || value === 'scam'
}

function transactionId(mode: AccountMode, count: number): string {
  return `SIM-${mode === 'main' ? 'M' : 'P'}-${String(count).padStart(6, '0')}`
}

function loadAccount(saved: unknown, mode: AccountMode): Account {
  const startingBalance = startingBalances[mode]
  const fresh: Account = { balance: startingBalance, ledger: [] }
  if (!isRecord(saved) || !Array.isArray(saved.ledger)) return fresh
  let paise = startingBalance * 100
  const ledger: Transaction[] = []
  for (const entry of saved.ledger as unknown[]) {
    if (!isRecord(entry) || entry.id !== transactionId(mode, ledger.length + 1) || !validRecipient(entry.recipient) ||
      !validAmount(entry.amount) || typeof entry.purpose !== 'string' || !validTime(entry.createdAt)) return fresh
    paise -= Math.round(entry.amount * 100)
    if (paise < 0) return fresh
    ledger.push({ id: entry.id, recipient: entry.recipient, amount: entry.amount, purpose: entry.purpose, createdAt: entry.createdAt })
  }
  return { balance: paise / 100, ledger }
}

export function createPaymentState(saved?: unknown): PaymentState {
  const snapshot = isRecord(saved) && saved.version === 1 ? saved : {}
  const mode = snapshot.mode === 'practice' ? 'practice' : 'main'
  const draft = validDraft(snapshot.draft) && (snapshot.draft.action !== 'unknown' || snapshot.draft.qr) ? snapshot.draft : null
  const accounts = isRecord(snapshot.accounts) ? snapshot.accounts : {}
  const practiceCompletions = { ...emptyCompletions }
  if (isRecord(snapshot.practiceCompletions)) {
    for (const scenario of Object.keys(emptyCompletions) as PracticeScenario[]) {
      const count = snapshot.practiceCompletions[scenario]
      if (validTime(count)) practiceCompletions[scenario] = count
    }
  }
  return {
    mode, draft, interrupted: !!draft, phase: draft ? 'clarifying' : 'idle', shield: null, result: null, error: null,
    accounts: { main: loadAccount(accounts.main, 'main'), practice: loadAccount(accounts.practice, 'practice') },
    practiceCompletions, scenario: mode === 'practice' && isScenario(snapshot.scenario) ? snapshot.scenario : null,
    practiceRecorded: !!draft && mode === 'practice' && isScenario(snapshot.scenario) && snapshot.practiceRecorded === true,
  }
}

function isTerminal(phase: PaymentPhase): boolean {
  return phase === 'completed' || phase === 'failed' || phase === 'cancelled'
}

export function paymentSnapshot(state: PaymentState) {
  return {
    version: 1, mode: state.mode, accounts: state.accounts, practiceCompletions: state.practiceCompletions,
    draft: isTerminal(state.phase) ? null : state.draft, scenario: state.scenario, practiceRecorded: state.practiceRecorded,
  }
}

function clearFlow(state: PaymentState, phase: PaymentPhase): PaymentState {
  return { ...state, phase, draft: null, shield: null, interrupted: false, result: null, error: null, practiceRecorded: false }
}

function reviewDraft(state: PaymentState, draft: PaymentDraft, now: number): PaymentState {
  const account = state.accounts[state.mode]
  const shield = intentShield(draft, account.ledger, now)
  const next = { ...state, draft, shield, interrupted: false, result: null, error: null }

  if (draft.action === 'balance' && !draft.qr) {
    return { ...next, phase: 'completed', result: { kind: 'balance', balance: account.balance } }
  }
  if (shield.reasons.some(rule => rule.severity === 'BLOCK' && rule.id !== 'recipient_ambiguity')) {
    return { ...next, phase: 'blocked' }
  }
  if (draft.action !== 'send' || !draft.recipient || draft.recipientAmbiguous || draft.amountAmbiguous || draft.amount === null) {
    return { ...next, phase: 'clarifying' }
  }
  return { ...next, phase: 'awaiting_confirmation' }
}

function verify(state: PaymentState, now: number, acknowledge: boolean): PaymentState {
  if (!state.draft) return state
  const shield = intentShield(state.draft, state.accounts[state.mode].ledger, now)
  if (shield.level === 'BLOCK') return { ...state, shield, phase: 'blocked' }
  if (shield.level === 'CAUTION') {
    const sameCautions = shield.reasons.every(rule => state.shield?.reasons.some(previous => previous.id === rule.id))
    if (!acknowledge || !sameCautions) return { ...state, shield, phase: 'verifying' }
  }
  return { ...state, shield, phase: 'authenticating' }
}

function authorize(state: PaymentState, event: Extract<PaymentEvent, { type: 'AUTHORIZE' }>): PaymentState {
  const draft = state.draft
  if (!draft || draft.action !== 'send' || !draft.recipient || !validAmount(draft.amount) || draft.amountAmbiguous) return state

  const checked = verify(state, event.now, true)
  if (checked.phase !== 'authenticating') return checked
  const account = state.accounts[state.mode]
  if (event.injectFailure) return { ...checked, phase: 'failed', error: 'network' }
  if (draft.amount > account.balance) return { ...checked, phase: 'failed', error: 'insufficient_funds' }

  const transaction: Transaction = {
    id: transactionId(state.mode, account.ledger.length + 1), recipient: draft.recipient,
    amount: draft.amount, purpose: draft.purpose, createdAt: event.now,
  }
  const balance = (Math.round(account.balance * 100) - Math.round(draft.amount * 100)) / 100
  const accounts = { ...state.accounts, [state.mode]: { balance, ledger: [...account.ledger, transaction] } }
  return { ...checked, accounts, phase: 'completed', result: { kind: 'payment', transaction } }
}

function completeScenario(state: PaymentState, scenario: PracticeScenario): PaymentState {
  if (state.mode !== 'practice' || state.scenario !== scenario || state.practiceRecorded) return state
  if (scenario === 'scam') {
    if (state.phase !== 'blocked' || !state.shield?.reasons.some(rule => rule.id === 'direction')) return state
  } else if (scenario === 'balance') {
    if (state.phase !== 'completed' || state.result?.kind !== 'balance') return state
  } else {
    if (state.phase !== 'completed' || state.result?.kind !== 'payment' || state.shield?.level !== 'OK') return state
    const { recipient, amount } = state.result.transaction
    if (scenario === 'merchant'
      ? recipient.id !== 'sharma-medical' || amount !== 250
      : !['rahul', 'amit'].includes(recipient.id) || amount !== 500) return state
  }
  return {
    ...state, practiceRecorded: true,
    practiceCompletions: { ...state.practiceCompletions, [scenario]: state.practiceCompletions[scenario] + 1 },
  }
}

export function paymentReducer(state: PaymentState, event: PaymentEvent): PaymentState {
  if ('now' in event && !validTime(event.now)) return state
  if (state.interrupted && event.type !== 'RESUME' && event.type !== 'CANCEL') return state

  switch (event.type) {
    case 'LISTEN':
      if (state.phase === 'scanning' || state.phase === 'listening') return state
      return { ...(isTerminal(state.phase) ? clearFlow(state, 'idle') : state), phase: 'listening', shield: null }
    case 'STOP_LISTEN':
      if (state.phase !== 'listening') return state
      return state.draft ? reviewDraft(state, state.draft, event.now) : clearFlow(state, 'idle')
    case 'INTERPRET':
      if (state.phase === 'scanning' || state.phase === 'interpreting') return state
      return { ...(event.fresh || isTerminal(state.phase) ? clearFlow(state, 'idle') : state), phase: 'interpreting', shield: null }
    case 'RESOLVE': {
      if (state.phase !== 'interpreting' || !validDraft(event.draft)) return state
      const priorQr = state.draft?.qr
      const action = priorQr && state.draft?.action === 'receive' ? 'receive' : event.draft.action
      const draft = { ...event.draft, action, qr: priorQr ?? event.draft.qr }
      return reviewDraft(state, draft, event.now)
    }
    case 'START_SCAN': {
      if (!['idle', 'clarifying', 'awaiting_confirmation', 'blocked'].includes(state.phase)) return state
      return { ...state, phase: 'scanning', shield: null, draft: state.draft ?? { ...emptyDraft(), action: 'send' } }
    }
    case 'SCAN_MATCH': {
      if (state.phase !== 'scanning' || !state.draft || !validQr(event.qr)) return state
      const { draft } = state
      const { qr } = event
      const intendedRecipient = draft.recipient?.id.startsWith('qr:') ? null : draft.recipient
      const recipient = intendedRecipient ?? (draft.recipientAmbiguous ? null : {
        id: `qr:${normalizeAddress(qr.address)}`, name: qr.payee, address: qr.address,
      })
      // An older scan may have copied the amount and note into the draft.
      const legacyAmount = draft.amountFromQr === undefined && !!draft.qr && draft.amount !== null
      const amount = draft.amountFromQr || legacyAmount ? null : draft.amount
      const purpose = (draft.purposeFromQr ?? !!draft.qr) ? '' : draft.purpose
      const amountAmbiguous = draft.amountAmbiguous || legacyAmount
      const amountFromQr = !amountAmbiguous && amount === null && qr.amount !== null
      const purposeFromQr = !purpose && !!qr.note
      return reviewDraft(state, {
        ...draft, qr, recipient, action: draft.action === 'receive' ? 'receive' : 'send',
        amount: amountFromQr ? qr.amount : amount, amountAmbiguous, amountFromQr,
        purpose: purposeFromQr ? qr.note : purpose, purposeFromQr,
      }, event.now)
    }
    case 'STOP_SCAN':
      return state.phase === 'scanning' && state.draft ? reviewDraft(state, state.draft, event.now) : state
    case 'CONFIRM':
      return state.phase === 'awaiting_confirmation' ? { ...state, phase: 'verifying', shield: null } : state
    case 'VERIFY':
      return state.phase === 'verifying' && !state.shield ? verify(state, event.now, false) : state
    case 'RECONFIRM':
      return state.phase === 'verifying' && state.shield?.level === 'CAUTION' ? verify(state, event.now, true) : state
    case 'AUTHORIZE':
      return state.phase === 'authenticating' ? authorize(state, event) : state
    case 'CANCEL':
      return state.phase === 'idle' || isTerminal(state.phase) ? state : clearFlow(state, 'cancelled')
    case 'INTERRUPT':
      return state.draft && !isTerminal(state.phase)
        ? { ...state, phase: 'clarifying', interrupted: true, shield: null }
        : state
    case 'RESUME':
      return state.interrupted && state.draft ? reviewDraft(state, state.draft, event.now) : state
    case 'RESET':
      return clearFlow(state, 'idle')
    case 'SET_MODE':
      if (event.mode === state.mode || (state.phase !== 'idle' && !isTerminal(state.phase))) return state
      return { ...clearFlow(state, 'idle'), mode: event.mode, scenario: null }
    case 'SET_SCENARIO':
      if (state.mode !== 'practice' || (state.phase !== 'idle' && !isTerminal(state.phase))) return state
      return { ...clearFlow(state, 'idle'), scenario: event.scenario }
    case 'COMPLETE_SCENARIO':
      return completeScenario(state, event.scenario)
    default:
      return state
  }
}
