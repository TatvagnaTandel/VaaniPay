import { expect, it } from 'vitest'
import { confirmAlias, contacts, loadCustomContacts, resolveContacts, upsertCustomContact } from './contacts'
import { emptyDraft, intentShield } from './engine'
import { parseIntent } from './parser'
import { contactPayee } from '../ui/command'

it('round-trips a custom contact and preserves exact address checks in payment review', () => {
  const stored = upsertCustomContact([], { id: 'custom:1', name: '  Meera Shah  ', upi: ' MEERA.SHAH@Demo ' })
  const directory = [...contacts, ...loadCustomContacts(JSON.parse(JSON.stringify(stored)))]
  const command = parseIntent('Send ₹200 to Meera Shah', 'en')
  const [meera] = resolveContacts(command.recipientRef!, {}, directory)
  expect(meera).toMatchObject({ name: 'Meera Shah', upi: 'meera.shah@demo' })
  expect(resolveContacts('meera.shah@demo', {}, directory)).toEqual([meera])
  expect(resolveContacts('meera-shah@demo', {}, directory)).toEqual([])

  const draft = { ...emptyDraft(), action: 'send', recipient: contactPayee(meera), amount: 200 } as const
  const qr = { address: meera.upi, payee: meera.name, amount: 200, note: '', recurring: false }
  expect(intentShield({ ...draft, qr }, [], 1).level).toBe('OK')
  expect(intentShield({ ...draft, qr: { ...qr, address: 'meera-shah@demo' } }, [], 1).level).toBe('BLOCK')
  expect(intentShield({ ...draft, qr: { ...qr, payee: 'Someone else' } }, [], 1).level).toBe('BLOCK')
})

it('rejects invalid and duplicate addresses and lets a custom contact be edited in place', () => {
  expect(upsertCustomContact([], { id: 'custom:1', name: 'Meera', upi: 'missing-bank' })).toBeNull()
  expect(upsertCustomContact([], { id: 'custom:1', name: 'Meera', upi: 'RAHUL@SIMULATION' })).toBeNull()
  expect(upsertCustomContact([], { id: 'custom:1', name: 'Meera\u202e', upi: 'meera@demo' })).toBeNull()
  expect(loadCustomContacts([{ id: 'rahul', name: 'Meera', upi: 'meera@demo' }])).toEqual([])

  const meera = { id: 'custom:1', name: 'Meera', upi: 'meera@demo' }
  const stored = upsertCustomContact([], meera)!
  expect(upsertCustomContact(stored, { ...meera, id: 'custom:2' })).toBeNull()
  expect(upsertCustomContact(stored, { ...meera, upi: 'new@demo' })).toMatchObject([
    { id: meera.id, name: meera.name, upi: 'new@demo' },
  ])
})

it('preserves ambiguity for overlapping names and a learned alias', () => {
  const stored = upsertCustomContact([], { id: 'custom:1', name: 'Buddy', upi: 'buddy@demo' })!
  const directory = [...contacts, ...stored]
  const aliases = confirmAlias({}, 'buddy', 'keshav', true)
  expect(resolveContacts('Buddy', aliases, directory).map(contact => contact.id)).toEqual(['custom:1', 'keshav'])
  const customAlias = confirmAlias({}, 'my friend', 'custom:1', true, directory)
  expect(resolveContacts('my friend', customAlias, directory)).toEqual(stored)
  expect(resolveContacts('my friend', customAlias)).toEqual([])
})

it('keeps named alternatives ambiguous when a custom name matches the entire phrase', () => {
  const stored = upsertCustomContact([], { id: 'custom:1', name: 'Rahul and Amit', upi: 'rahulamit@demo' })!
  expect(resolveContacts('Rahul and Amit', {}, [...contacts, ...stored]).map(contact => contact.id))
    .toEqual(['custom:1', 'rahul', 'amit'])
})
