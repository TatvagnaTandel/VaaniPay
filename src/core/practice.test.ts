import { expect, it } from 'vitest'
import { getScenarios } from './practice'
import { parseIntent } from './parser'
import { resolveContacts } from './contacts'

it.each(['en','hi','gu','hinglish'] as const)('starts every %s practice scenario with a usable prompt', language => {
  for (const scenario of getScenarios(language)) {
    const result = parseIntent(scenario.prompt,language)
    if (scenario.id === 'scam') expect(result.action).toBe('receive')
    if (scenario.id === 'balance') expect(result.action).toBe('balance')
    if (scenario.id === 'merchant' || scenario.id === 'family') {
      expect(result.action).toBe('send')
      const ids = resolveContacts(result.recipientRef ?? '').map(contact => contact.id)
      expect(ids).toEqual(scenario.id === 'merchant' ? ['sharma-medical'] : ['rahul', 'amit'])
    }
  }
})
