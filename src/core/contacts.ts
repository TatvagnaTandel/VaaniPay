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

function listedMatches(key: string): Contact[] {
  return contacts.filter(contact =>
    [contact.id, contact.name, contact.upi, contact.description, ...contact.aliases]
      .some(alias => contactKey(alias) === key),
  )
}

export function resolveContacts(reference: string, aliases: Record<string, string> = {}): Contact[] {
  const key = contactKey(reference)
  if (!key) return []

  const matches = listedMatches(key)
  if (matches.length) return matches
  const aliasId = Object.hasOwn(aliases, key) ? aliases[key] : undefined
  if (aliasId) return contacts.filter(contact => contact.id === aliasId)

  const parts = key.split(/\s+(?:or|and|ya|aur|या|और|કે|અથવા|અને)\s+/u)
  if (parts.length < 2) return []

  const options = parts.map(part => {
    const known = listedMatches(part)
    return known.length ? known : contacts.filter(contact =>
      Object.hasOwn(aliases, part) && contact.id === aliases[part],
    )
  })
  return options.every(option => option.length) ? [...new Set(options.flat())] : []
}

export function confirmAlias(
  current: Record<string, string>,
  alias: string,
  contactId: string,
  confirmed: boolean,
): Record<string, string> {
  const key = contactKey(alias)
  if (!confirmed || !key || !contacts.some(contact => contact.id === contactId)) return current
  if (listedMatches(key).length || (Object.hasOwn(current, key) && current[key] === contactId)) return current
  return { ...current, [key]: contactId }
}
