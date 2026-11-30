import type { Contact } from '../core/contacts'
import { emptyDraft, type PaymentDraft as Draft } from '../core/engine'
import type { ParsedIntent } from '../core/parser'

export function isApproval(text: string) {
  return /^(?:yes|correct|confirm|haan|ha|han|हाँ|हां|सही है|હા|બરાબર)[.!।\s]*$/iu
    .test(text.trim())
}

export function isCancellation(text: string) {
  return /^(?:cancel|stop|no|nahi|nahin|रद्द|नहीं|रुको|રદ|ના|બંધ)[.!।\s]*$/iu
    .test(text.trim())
}

export function contactPayee(contact: Contact) {
  return { id: contact.id, name: contact.name, address: contact.upi }
}

export function startsNewCommand(input: ParsedIntent) {
  return !input.explicitCorrection && (input.action === 'send' || input.action === 'receive' || input.action === 'balance')
}

export function draftFor(
  input: ParsedIntent,
  candidates: Contact[],
  previous: Draft | null | undefined,
  command = '',
): Draft {
  const prior = (startsNewCommand(input) ? null : previous) ?? emptyDraft()
  const amountAmbiguous = input.ambiguity.includes('ambiguous_amount') ||
    input.ambiguity.includes('invalid_amount') ||
    (prior.amountAmbiguous && input.amount === null)
  const family = /\b(?:son|daughter|father|mother|brother|sister|beta|bete|beti|bhai)\b|बेट[ाेी]|भाई|દીકર|પુત્ર|ભાઈ/iu.test(command)
  const familyRequest = family && /\b(?:asked|requested|request)\b|माँगा|मांगा|માગ્યો|માગી/iu.test(command)
  const requesterUnknown = /\b(?:unknown|new|unfamiliar) (?:phone )?number\b|अनजान नंबर|અજાણ્યા નંબર/iu.test(command)
  return {
    ...prior,
    action: input.action === 'send' || input.action === 'receive' || input.action === 'balance' ? input.action : prior.action,
    recipientRef: input.recipientRef ?? prior.recipientRef,
    recipient: input.recipientRef ? (candidates.length === 1 ? contactPayee(candidates[0]) : null) : prior.recipient,
    recipientAmbiguous: input.recipientRef ? candidates.length > 1 : prior.recipientAmbiguous,
    amount: amountAmbiguous ? null : input.amount ?? prior.amount,
    amountAmbiguous,
    amountFromQr: input.amount !== null || amountAmbiguous ? false : prior.amountFromQr,
    purpose: input.purpose || prior.purpose,
    purposeFromQr: input.purpose ? false : prior.purposeFromQr,
    recurring: input.recurring || prior.recurring,
    familyRequest: prior.familyRequest || familyRequest,
    requesterKnown: prior.requesterKnown && !(familyRequest && requesterUnknown),
  }
}
