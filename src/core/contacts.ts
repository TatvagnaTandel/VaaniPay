import { isUpiAddress } from './qr'

export interface Contact {
  id: string
  name: string
  description: string
  upi: string
  aliases: string[]
  kind: 'family' | 'person' | 'merchant'
  locality: string
  phone?: string
}

export const contacts: Contact[] = [
  {
    id: 'rahul', name: 'Rahul', description: 'Your elder son', upi: 'rahul@simulation',
    aliases: ['राहुल', 'રાહુલ', 'Rahu', 'my son', 'son', 'mere bete', 'mera beta', 'मेरे बेटे', 'मेरा बेटा', 'माझा मुलगा', 'મારા દીકરા', 'મારો દીકરો', 'your elder son', 'my elder son', 'elder son', 'bada beta', 'बड़ा बेटा', 'મોટો દીકરો'],
    kind: 'family', locality: 'Kothrud', phone: '0000000001',
  },
  {
    id: 'amit', name: 'Amit', description: 'Your younger son', upi: 'amit@simulation',
    aliases: ['अमित', 'અમિત', 'Ami', 'my son', 'son', 'mere bete', 'mera beta', 'मेरे बेटे', 'मेरा बेटा', 'माझा मुलगा', 'મારા દીકરા', 'મારો દીકરો', 'your younger son', 'my younger son', 'younger son', 'chhota beta', 'छोटा बेटा', 'નાનો દીકરો'],
    kind: 'family', locality: 'Baner', phone: '0000000002',
  },
  {
    id: 'keshav', name: 'Keshav', description: 'Family friend', upi: 'keshav@simulation',
    aliases: ['केशव', 'કેશવ', 'Keshaw', 'Keshu', 'केशू', 'કેશુ'],
    kind: 'person', locality: 'Camp', phone: '0000000003',
  },
  {
    id: 'sharma-medical', name: 'Sharma Medical Store', description: 'Pharmacy next to your home', upi: 'sharma-medical@simulation',
    aliases: [
      'Sharma Medical', 'शर्मा मेडिकल स्टोर', 'શર્મા મેડિકલ સ્ટોર', 'pharmacy next to my home',
      'pharmacy next door', 'kothrud pharmacy', 'ghar ke bagal wala pharmacy ka bhaiya',
      'घर के बगल वाला फार्मेसी का भैया', 'ઘરની બાજુની દવાની દુકાન',
    ],
    kind: 'merchant', locality: 'Kothrud',
  },
]

function contactKey(reference: string): string {
  return reference.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}@]+/gu, ' ').trim()
}

export function upsertCustomContact(current: readonly Contact[], value: unknown): Contact[] | null {
  if (typeof value !== 'object' || !value) return null
  const { id, name, upi } = value as Record<string, unknown>
  if (typeof id !== 'string' || !/^custom:[a-z\d-]+$/u.test(id) ||
    typeof name !== 'string' || typeof upi !== 'string') return null

  const displayName = name.trim()
  const address = upi.trim().toLowerCase()
  if (!contactKey(displayName) || displayName.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name) ||
    !isUpiAddress(address) || contacts.some(contact => contact.upi === address) ||
    current.some(contact => contact.id !== id && contact.upi === address)) return null

  const saved: Contact = { id, name: displayName, upi: address, aliases: [], description: '', locality: '', kind: 'person' }
  return current.some(contact => contact.id === id)
    ? current.map(contact => contact.id === id ? saved : contact)
    : [...current, saved]
}

export function loadCustomContacts(value: unknown): Contact[] {
  if (!Array.isArray(value)) return []
  return value.reduce<Contact[]>((current, contact) => upsertCustomContact(current, contact) ?? current, [])
}

function listedMatches(key: string, directory: readonly Contact[]): Contact[] {
  return directory.filter(contact =>
    [contact.id, contact.name, contact.description, ...contact.aliases].some(alias => contactKey(alias) === key),
  )
}

export function resolveContacts(
  reference: string,
  aliases: Record<string, string> = {},
  directory: readonly Contact[] = contacts,
): Contact[] {
  function find(value: string): Contact[] {
    const address = value.trim().toLowerCase()
    if (isUpiAddress(address)) return directory.filter(contact => contact.upi === address)
    const key = contactKey(value)
    if (!key) return []
    const matches = listedMatches(key, directory)
    const aliasId = Object.hasOwn(aliases, key) ? aliases[key] : undefined
    const aliased = directory.find(contact => contact.id === aliasId)
    return aliased && !matches.includes(aliased) ? [...matches, aliased] : matches
  }

  const matches = find(reference)
  const parts = reference.normalize('NFKC').split(/\s+(?:or|and|ya|aur|या|और|કે|અથવા|અને)\s+/iu)
  if (parts.length < 2) return matches
  const options = parts.map(find)
  return options.every(option => option.length) ? [...new Set([...matches, ...options.flat()])] : matches
}

export function confirmAlias(
  current: Record<string, string>,
  alias: string,
  contactId: string,
  confirmed: boolean,
  directory: readonly Contact[] = contacts,
): Record<string, string> {
  const key = contactKey(alias)
  if (!confirmed || !key || isUpiAddress(alias.trim()) || !directory.some(contact => contact.id === contactId)) return current
  if (listedMatches(key, directory).length || (Object.hasOwn(current, key) && current[key] === contactId)) return current
  return { ...current, [key]: contactId }
}
