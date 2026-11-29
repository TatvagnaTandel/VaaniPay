import { parseIntent, type Language, type ParsedIntent } from './parser'

export type ParsingAdapter = (request: { text: string; language: Language }, signal: AbortSignal) => Promise<unknown>

export const mockBackendProxy: ParsingAdapter = async ({ text, language }) => {
  const { action, recipientRef, amount, currency, recurring, purpose } = parseIntent(text, language)
  return JSON.stringify({ action, recipientRef, amount, currency, recurring, purpose })
}

export async function parseWithAdapter(text: string, language: Language, adapter?: ParsingAdapter): Promise<ParsedIntent> {
  const parsed = parseIntent(text, language)
  if (!adapter || parsed.action !== 'send' || parsed.amount === null || !parsed.recipientRef || parsed.ambiguity.length || parsed.purpose) return parsed

  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => {
      resolve(null)
      controller.abort()
    }, 400)
  })
  try {
    const response = await Promise.race([adapter({ text, language }, controller.signal), timeout])
    const candidate: unknown = typeof response === 'string' ? JSON.parse(response) : response
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return parsed
    const { action, recipientRef, amount, currency, recurring, purpose } = candidate as Record<string, unknown>
    if (action !== parsed.action || recipientRef !== parsed.recipientRef || amount !== parsed.amount ||
      currency !== parsed.currency || recurring !== parsed.recurring || typeof purpose !== 'string') return parsed

    const note = purpose.trim()
    return note && note.length <= 120 && !/\p{Cc}/u.test(note) ? { ...parsed, purpose: note } : parsed
  } catch {
    return parsed
  } finally {
    clearTimeout(timer)
  }
}
